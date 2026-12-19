// IPC handlers: the only way the UI reaches the database.
// The signed-in user lives here in the main process, never in the UI.
import { BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { join } from 'node:path';
import { getDatabaseInfo } from './db/index.js';
import { AuthError, getUser, needsSetup, setupOwner, signIn } from './services/auth.js';
import { createSpace, getAccount, getSidebar } from './services/workspace.js';
import * as work from './services/work.js';
import * as planning from './services/planning.js';
import * as tracking from './services/tracking.js';
import { addAttachments, attachmentPath, removeAttachment, removeFiles } from './attachments.js';

/** Turns errors into plain objects; only AuthError messages reach the UI. */
function wrap(fn) {
  return async (_event, ...args) => {
    try {
      return { ok: true, data: await fn(...args) };
    } catch (err) {
      if (err instanceof AuthError) return { ok: false, error: err.message, field: err.field };
      console.error(err);
      return { ok: false, error: 'Something went wrong. Please try again.' };
    }
  };
}

export function registerIpc({ db, dbPath, app, onAuthChange }) {
  let currentUserId = null;

  const requireUser = () => {
    const user = currentUserId && getUser(db, currentUserId);
    if (!user || user.status !== 'active') {
      currentUserId = null;
      throw new AuthError('Please sign in again.');
    }
    return user;
  };

  const setUser = (id) => {
    currentUserId = id;
    onAuthChange(!!id);
  };

  const handle = (channel, fn) => ipcMain.handle(channel, wrap(fn));

  handle('app:info', () => ({ name: app.getName(), version: app.getVersion() }));

  handle('auth:state', () => ({
    needsSetup: needsSetup(db),
    user: currentUserId ? getUser(db, currentUserId) : null,
    account: getAccount(db)
  }));
  handle('auth:setup', async (input) => {
    const user = await setupOwner(db, input);
    setUser(user.id);
    return user;
  });
  handle('auth:signIn', async (login, password) => {
    const user = await signIn(db, login, password);
    setUser(user.id);
    return user;
  });
  handle('auth:signOut', () => {
    setUser(null);
    return true;
  });

  handle('db:info', () => {
    requireUser();
    return getDatabaseInfo(db, dbPath);
  });
  handle('workspace:sidebar', () => getSidebar(db, requireUser().id));
  handle('spaces:create', (input) => createSpace(db, requireUser().id, input));

  // Step 3, part 1: core work. Each handler passes the signed-in user's id.
  const uid = () => requireUser().id;
  const files = join(app.getPath('userData'), 'attachments');

  handle('spaces:rename', (id, name) => work.renameSpace(db, uid(), id, name));
  handle('spaces:delete', (id) => work.deleteSpace(db, uid(), id));
  handle('folders:create', (input) => work.createFolder(db, uid(), input));
  handle('folders:rename', (id, name) => work.renameFolder(db, uid(), id, name));
  handle('folders:delete', (id) => work.deleteFolder(db, uid(), id));
  handle('projects:create', (input) => work.createProject(db, uid(), input));
  handle('projects:rename', (id, name) => work.renameProject(db, uid(), id, name));
  handle('projects:delete', (id) => work.deleteProject(db, uid(), id));

  handle('work:get', (scope) => work.getWork(db, uid(), scope));
  handle('tasks:get', (id) => work.getTask(db, uid(), id));
  handle('tasks:create', (input) => work.createTask(db, uid(), input));
  handle('tasks:update', (id, patch) => work.updateTask(db, uid(), id, patch));
  handle('tasks:delete', async (id) => {
    const { files: paths } = work.deleteTask(db, uid(), id);
    await removeFiles(files, paths);
    return true;
  });

  handle('comments:add', (taskId, body) => work.addComment(db, uid(), taskId, body));
  handle('comments:edit', (id, body) => work.editComment(db, uid(), id, body));
  handle('comments:delete', (id) => work.deleteComment(db, uid(), id));

  handle('checklists:create', (taskId, name) => work.createChecklist(db, uid(), taskId, name));
  handle('checklists:rename', (id, name) => work.renameChecklist(db, uid(), id, name));
  handle('checklists:delete', (id) => work.deleteChecklist(db, uid(), id));
  handle('checklists:addItem', (id, text) => work.addChecklistItem(db, uid(), id, text));
  handle('checklists:updateItem', (id, patch) => work.updateChecklistItem(db, uid(), id, patch));
  handle('checklists:deleteItem', (id) => work.deleteChecklistItem(db, uid(), id));

  // Attachments: the file picker runs here, so the UI never sees file paths.
  handle('attachments:add', async (taskId) => {
    const userId = uid();
    work.canAttach(db, userId, taskId);
    const win = BrowserWindow.getFocusedWindow();
    const result = await dialog.showOpenDialog(win, { title: 'Attach files', properties: ['openFile', 'multiSelections'] });
    if (result.canceled || !result.filePaths.length) return [];
    return addAttachments(db, userId, files, taskId, result.filePaths);
  });
  handle('attachments:open', async (id) => {
    const error = await shell.openPath(attachmentPath(db, uid(), files, id));
    if (error) throw new AuthError(`Windows could not open the file: ${error}`);
    return true;
  });
  handle('attachments:show', (id) => {
    shell.showItemInFolder(attachmentPath(db, uid(), files, id));
    return true;
  });
  handle('attachments:delete', (id) => removeAttachment(db, uid(), files, id));

  // Step 3, part 2: planning.
  handle('dependencies:add', (taskId, otherId, relation) => planning.addDependency(db, uid(), taskId, otherId, relation));
  handle('dependencies:remove', (taskId, otherId) => planning.removeDependency(db, uid(), taskId, otherId));
  handle('dependencies:choices', (taskId, query) => planning.dependencyChoices(db, uid(), taskId, query));

  handle('fields:create', (input) => planning.createField(db, uid(), input));
  handle('fields:update', (id, patch) => planning.updateField(db, uid(), id, patch));
  handle('fields:delete', (id) => planning.deleteField(db, uid(), id));
  handle('fields:setValue', (taskId, fieldId, value) => planning.setFieldValue(db, uid(), taskId, fieldId, value));

  handle('recurrence:set', (taskId, input) => planning.setRecurrence(db, uid(), taskId, input));

  handle('templates:list', (kind) => planning.listTemplates(db, uid(), kind));
  handle('templates:saveTask', (taskId, input) => planning.saveTaskTemplate(db, uid(), taskId, input));
  handle('templates:saveProject', (projectId, input) => planning.saveProjectTemplate(db, uid(), projectId, input));
  handle('templates:createTask', (id, input) => planning.createTaskFromTemplate(db, uid(), id, input));
  handle('templates:createProject', (id, input) => planning.createProjectFromTemplate(db, uid(), id, input));
  handle('templates:rename', (id, name) => planning.renameTemplate(db, uid(), id, name));
  handle('templates:delete', (id) => planning.deleteTemplate(db, uid(), id));
  // Step 3, part 3: time tracking, timesheets, goals and dashboards.
  handle('time:current', () => tracking.currentTimer(db, uid()));
  handle('time:start', (taskId, description) => tracking.startTimer(db, uid(), taskId, description));
  handle('time:stop', () => tracking.stopTimer(db, uid()));
  handle('time:task', (taskId) => tracking.taskTime(db, uid(), taskId));
  handle('time:add', (taskId, input) => tracking.addTimeEntry(db, uid(), taskId, input));
  handle('time:update', (id, patch) => tracking.updateTimeEntry(db, uid(), id, patch));
  handle('time:delete', (id) => tracking.deleteTimeEntry(db, uid(), id));
  handle('time:timesheet', (input) => tracking.timesheet(db, uid(), input));

  handle('goals:list', () => tracking.listGoals(db, uid()));
  handle('goals:get', (id) => tracking.getGoal(db, uid(), id));
  handle('goals:create', (input) => tracking.createGoal(db, uid(), input));
  handle('goals:update', (id, patch) => tracking.updateGoal(db, uid(), id, patch));
  handle('goals:delete', (id) => tracking.deleteGoal(db, uid(), id));
  handle('goals:addTarget', (goalId, input) => tracking.addTarget(db, uid(), goalId, input));
  handle('goals:updateTarget', (id, patch) => tracking.updateTarget(db, uid(), id, patch));
  handle('goals:deleteTarget', (id) => tracking.deleteTarget(db, uid(), id));
  handle('goals:taskChoices', (query, includeIds) => tracking.goalTaskChoices(db, uid(), query, includeIds));

  handle('dashboards:list', () => tracking.listDashboards(db, uid()));
  handle('dashboards:get', (id, filters) => tracking.getDashboard(db, uid(), id, filters));
  handle('dashboards:create', (input) => tracking.createDashboard(db, uid(), input));
  handle('dashboards:update', (id, patch) => tracking.updateDashboard(db, uid(), id, patch));
  handle('dashboards:delete', (id) => tracking.deleteDashboard(db, uid(), id));
  handle('dashboards:addWidget', (id, input) => tracking.addWidget(db, uid(), id, input));
  handle('dashboards:removeWidget', (id) => tracking.removeWidget(db, uid(), id));
  handle('dashboards:moveWidget', (id, step) => tracking.moveWidget(db, uid(), id, step));
}
