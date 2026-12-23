// IPC handlers: the only way the UI reaches the database.
// The signed-in user lives here in the main process, never in the UI.
import { BrowserWindow, Notification, dialog, ipcMain, shell } from 'electron';
import { randomUUID } from 'node:crypto';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { join } from 'node:path';
import { AuthError, getUser, needsSetup, setupOwner, signIn } from './services/auth.js';
import { createSpace, getAccount, getSidebar } from './services/workspace.js';
import { createSession, endSession, hash as tokenHash, resumeSession } from './services/sessions.js';
import * as people from './services/users.js';
import * as work from './services/work.js';
import * as planning from './services/planning.js';
import * as tracking from './services/tracking.js';
import * as time from './services/time.js';
import * as timesheets from './services/timesheets.js';
import * as inbox from './services/inbox.js';
import * as docs from './services/docs.js';
import * as automations from './services/automations.js';
import * as finder from './services/search.js';
import * as transfer from './services/transfer.js';
import * as clients from './services/clients.js';
import * as reports from './services/reports.js';
import * as invoices from './services/invoices.js';
import * as appearance from './services/appearance.js';
import { savePdf } from './printPdf.js';
import { registerBackupIpc } from './backupIpc.js';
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

export function registerIpc({ db, app, onAuthChange, sessionStore }) {
  // A remembered sign-in from the last run keeps you signed in after a restart.
  let sessionToken = sessionStore?.read() ?? null;
  let currentUserId = sessionToken ? resumeSession(db, sessionToken) : null;
  if (sessionToken && !currentUserId) {
    sessionStore.clear();
    sessionToken = null;
  }

  const requireUser = () => {
    const user = currentUserId && getUser(db, currentUserId);
    if (!user || user.status !== 'active') {
      if (currentUserId) setUser(null);
      throw new AuthError('Please sign in again.');
    }
    // A temporary password (new user or reset) must be replaced before anything else.
    if (user.mustChangePassword) throw new AuthError('Choose a new password first.');
    return user;
  };

  const setUser = (id) => {
    if (sessionToken) endSession(db, sessionToken);
    sessionToken = null;
    sessionStore?.clear();
    if (id && sessionStore) {
      sessionToken = createSession(db, id);
      sessionStore.write(sessionToken);
    }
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

  // Choosing a new password after signing in with a temporary one: the only
  // call allowed while "must change password" is set.
  handle('auth:changePassword', async (input) => {
    if (!currentUserId) throw new AuthError('Please sign in again.');
    return people.changePassword(db, currentUserId, input, sessionToken ? tokenHash(sessionToken) : null);
  });

  // Users, roles, profiles and space members.
  handle('users:list', () => people.listUsers(db, requireUser().id));
  handle('users:create', (input) => people.createUser(db, requireUser().id, input));
  handle('users:update', (id, patch) => people.updateUser(db, requireUser().id, id, patch));
  handle('users:setActive', (id, active) => people.setUserActive(db, requireUser().id, id, !!active));
  handle('users:resetPassword', (id, input) => people.resetPassword(db, requireUser().id, id, input));
  handle('roles:list', () => people.listRoles(db, requireUser().id));
  handle('profile:get', () => people.getProfile(db, requireUser().id));
  handle('profile:update', (input) => people.updateProfile(db, requireUser().id, input));
  handle('account:get', () => people.getAccountProfile(db, requireUser().id));
  handle('account:update', (input) => people.updateAccountProfile(db, requireUser().id, input));
  handle('spaceMembers:list', (spaceId) => people.listSpaceMembers(db, requireUser().id, spaceId));
  handle('spaceMembers:add', (spaceId, userId, level) => people.addSpaceMember(db, requireUser().id, spaceId, userId, level));
  handle('spaceMembers:update', (spaceId, userId, level) => people.updateSpaceMember(db, requireUser().id, spaceId, userId, level));
  handle('spaceMembers:remove', (spaceId, userId) => people.removeSpaceMember(db, requireUser().id, spaceId, userId));

  handle('settings:appearance', () => appearance.getAppearance(db, requireUser().id));
  handle('settings:setAppearance', (patch) => appearance.setAppearance(db, requireUser().id, patch));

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

  // Clients, their contacts and the work linked to them.
  handle('clients:list', () => clients.listClients(db, uid()));
  handle('clients:get', (id) => clients.getClient(db, uid(), id));
  handle('clients:create', (input) => clients.createClient(db, uid(), input));
  handle('clients:update', (id, input) => clients.updateClient(db, uid(), id, input));
  handle('clients:setArchived', (id, archived) => clients.setClientArchived(db, uid(), id, !!archived));
  handle('clients:delete', (id) => clients.deleteClient(db, uid(), id));
  handle('clients:addContact', (id, input) => clients.addContact(db, uid(), id, input));
  handle('clients:updateContact', (id, input) => clients.updateContact(db, uid(), id, input));
  handle('clients:deleteContact', (id) => clients.deleteContact(db, uid(), id));
  handle('clients:choices', () => clients.clientChoices(db, uid()));
  handle('clients:linkChoices', (id) => clients.linkChoices(db, uid(), id));
  handle('clients:ofPlace', (place) => clients.placeClient(db, uid(), place));
  handle('clients:setPlace', (place, clientId) => clients.setPlaceClient(db, uid(), place, clientId));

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
  handle('time:current', () => time.currentTimer(db, uid()));
  handle('time:start', (taskId, input) => time.startTimer(db, uid(), taskId, input));
  handle('time:continue', (id) => time.continueEntry(db, uid(), id));
  handle('time:stop', () => time.stopTimer(db, uid()));
  handle('time:panel', (taskId) => time.trackPanel(db, uid(), taskId));
  handle('time:taskChoices', (query) => time.timeTaskChoices(db, uid(), query));
  handle('time:add', (taskId, input) => time.addTimeEntry(db, uid(), taskId, input));
  handle('time:update', (id, patch) => time.updateTimeEntry(db, uid(), id, patch));
  handle('time:delete', (ids) => time.deleteTimeEntries(db, uid(), ids));
  handle('time:deleted', () => time.listDeletedTime(db, uid()));
  handle('time:restore', (id) => time.restoreTimeEntry(db, uid(), id));
  handle('time:setEstimate', (taskId, personId, minutes) => time.setAssigneeEstimate(db, uid(), taskId, personId, minutes));
  handle('time:setCapacity', (personId, minutes) => time.setCapacity(db, uid(), personId, minutes));
  handle('time:report', (options) => time.timeReport(db, uid(), options));
  handle('time:settings', () => time.getTimeSettings(db, uid()));
  handle('time:updateSettings', (patch) => time.updateTimeSettings(db, uid(), patch));
  handle('time:setSubmitter', (personId, approverIds) => time.setSubmitter(db, uid(), personId, approverIds));
  handle('time:removeSubmitter', (personId) => time.removeSubmitter(db, uid(), personId));
  handle('time:addDayOff', (input) => time.addDayOff(db, uid(), input));
  handle('time:removeDayOff', (day) => time.removeDayOff(db, uid(), day));
  handle('time:renameLabel', (id, name) => time.renameLabel(db, uid(), id, name));
  handle('time:deleteLabel', (id) => time.deleteLabel(db, uid(), id));
  handle('time:space', (id) => time.getSpaceTime(db, uid(), id));
  handle('time:updateSpace', (id, input) => time.updateSpaceTime(db, uid(), id, input));

  handle('timesheets:get', (input) => timesheets.timesheet(db, uid(), input));
  handle('timesheets:pages', () => timesheets.timesheetPages(db, uid()));
  handle('timesheets:team', (input) => timesheets.teamTimesheets(db, uid(), input));
  handle('timesheets:submit', (week, comment) => timesheets.submitTimesheet(db, uid(), week, comment));
  handle('timesheets:withdraw', (week) => timesheets.withdrawTimesheet(db, uid(), week));
  handle('timesheets:review', (ids, action, comment) => timesheets.reviewTimesheets(db, uid(), ids, action, comment));
  handle('timesheets:comment', (id, body) => timesheets.commentTimesheet(db, uid(), id, body));
  handle('timesheets:approvals', (filters) => timesheets.listApprovals(db, uid(), filters));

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
  // Step 3, part 4: inbox, reminders, docs, automations, search, views and CSV.
  handle('inbox:list', (filter) => inbox.listNotifications(db, uid(), { filter }));
  handle('inbox:update', (id, patch) => inbox.updateNotification(db, uid(), id, patch));
  handle('inbox:bulk', (action) => inbox.bulkNotifications(db, uid(), action));
  handle('inbox:replies', () => inbox.listReplies(db, uid()));
  handle('inbox:assigned', (done) => inbox.listAssignedComments(db, uid(), { done }));
  handle('inbox:resolve', (id, resolved) => inbox.resolveMention(db, uid(), id, resolved));
  handle('inbox:myTasks', () => inbox.myTasks(db, uid()));
  handle('reminders:create', (input) => inbox.createReminder(db, uid(), input));
  handle('reminders:update', (id, patch) => inbox.updateReminder(db, uid(), id, patch));
  handle('reminders:delete', (id) => inbox.deleteReminder(db, uid(), id));

  handle('docs:list', (filters) => docs.listDocs(db, uid(), filters));
  handle('docs:get', (id) => docs.getDoc(db, uid(), id));
  handle('docs:create', (input) => docs.createDoc(db, uid(), input));
  handle('docs:update', (id, patch) => docs.updateDoc(db, uid(), id, patch));
  handle('docs:delete', (id) => docs.deleteDoc(db, uid(), id));

  handle('automations:list', (location) => automations.listAutomations(db, uid(), location));
  handle('automations:create', (input) => automations.createAutomation(db, uid(), input));
  handle('automations:update', (id, patch) => automations.updateAutomation(db, uid(), id, patch));
  handle('automations:delete', (id) => automations.deleteAutomation(db, uid(), id));

  handle('search:run', (query, options) => finder.search(db, uid(), query, options));
  handle('views:list', (scope) => finder.listViews(db, uid(), scope));
  handle('views:save', (input) => finder.saveView(db, uid(), input));
  handle('views:update', (id, patch) => finder.updateView(db, uid(), id, patch));
  handle('views:delete', (id) => finder.deleteView(db, uid(), id));

  // CSV: the save and open dialogs run here, so the UI never sees file paths.
  let lastExport = null; // full path of the last saved export, never sent to the UI
  const saveCsv = async (result) => {
    const win = BrowserWindow.getFocusedWindow();
    const choice = await dialog.showSaveDialog(win, {
      title: 'Export to CSV',
      defaultPath: join(app.getPath('documents'), result.fileName),
      filters: [{ name: 'CSV file', extensions: ['csv'] }]
    });
    if (choice.canceled || !choice.filePath) return { saved: false };
    await writeFile(choice.filePath, result.csv, 'utf8');
    lastExport = choice.filePath;
    return { saved: true, fileName: basename(choice.filePath), rowCount: result.rowCount };
  };
  handle('csv:exportTasks', (scope) => saveCsv(transfer.exportTasks(db, uid(), scope)));
  handle('csv:exportTime', (range) => saveCsv(transfer.exportTime(db, uid(), range)));

  // PDFs: request is what the hidden window shows (renderer print/PrintView.jsx).
  // Returns null when the person closes the save dialog.
  const exportPdf = async (fileName, request) => {
    const win = BrowserWindow.getFocusedWindow();
    const choice = await dialog.showSaveDialog(win, {
      title: 'Export to PDF',
      defaultPath: join(app.getPath('documents'), fileName),
      filters: [{ name: 'PDF file', extensions: ['pdf'] }]
    });
    if (choice.canceled || !choice.filePath) return null;
    await savePdf(choice.filePath, { request, countryCode: app.getLocaleCountryCode() });
    lastExport = choice.filePath;
    return basename(choice.filePath);
  };

  // Client progress reports: shown in the app, or saved as a PDF.
  handle('reports:client', (clientId, options) => reports.clientReport(db, uid(), clientId, options));
  handle('reports:exportClient', async (clientId, options) => {
    const userId = uid();
    const { fileName } = reports.checkReportExport(db, userId, clientId, options);
    const saved = await exportPdf(fileName, { kind: 'report', clientId, options });
    if (!saved) return { saved: false };
    reports.recordReportExport(db, userId, clientId, saved);
    return { saved: true, fileName: saved };
  });

  // Invoices from tracked time, and the billing details of clients.
  handle('clients:billing', (id) => invoices.clientBilling(db, uid(), id));
  handle('clients:updateBilling', (id, input) => invoices.updateClientBilling(db, uid(), id, input));
  handle('invoices:list', (clientId) => invoices.listInvoices(db, uid(), clientId ?? null));
  handle('invoices:unbilled', () => invoices.unbilledByClient(db, uid()));
  handle('invoices:preview', (clientId, options) => invoices.previewInvoice(db, uid(), clientId, options));
  handle('invoices:get', (id) => invoices.getInvoice(db, uid(), id));
  handle('invoices:create', (clientId, options) => invoices.createInvoice(db, uid(), clientId, options));
  handle('invoices:update', (id, patch) => invoices.updateInvoice(db, uid(), id, patch));
  handle('invoices:addLine', (id, input) => invoices.addInvoiceLine(db, uid(), id, input));
  handle('invoices:updateLine', (lineId, input) => invoices.updateInvoiceLine(db, uid(), lineId, input));
  handle('invoices:removeLine', (lineId) => invoices.removeInvoiceLine(db, uid(), lineId));
  handle('invoices:issue', (id, input) => invoices.issueInvoice(db, uid(), id, input));
  handle('invoices:markPaid', (id, paidOn) => invoices.markInvoicePaid(db, uid(), id, paidOn));
  handle('invoices:markUnpaid', (id) => invoices.markInvoiceUnpaid(db, uid(), id));
  handle('invoices:void', (id) => invoices.voidInvoice(db, uid(), id));
  handle('invoices:delete', (id) => invoices.deleteInvoice(db, uid(), id));
  handle('invoices:export', async (id) => {
    const userId = uid();
    const { fileName } = invoices.checkInvoiceExport(db, userId, id);
    const saved = await exportPdf(fileName, { kind: 'invoice', id });
    if (!saved) return { saved: false };
    invoices.recordInvoiceExport(db, userId, id, saved);
    return { saved: true, fileName: saved };
  });

  handle('csv:showExport', () => {
    if (lastExport) shell.showItemInFolder(lastExport);
    return Boolean(lastExport);
  });

  const pendingImports = new Map(); // token -> { text, fileName, projectId }
  handle('csv:pickImport', async (projectId) => {
    const userId = uid();
    const win = BrowserWindow.getFocusedWindow();
    const choice = await dialog.showOpenDialog(win, {
      title: 'Import tasks from CSV',
      properties: ['openFile'],
      filters: [{ name: 'CSV file', extensions: ['csv', 'txt'] }]
    });
    if (choice.canceled || !choice.filePaths.length) return null;
    const path = choice.filePaths[0];
    if ((await stat(path)).size > 20 * 1024 * 1024) throw new AuthError('That file is larger than 20 MB.');
    const text = await readFile(path, 'utf8');
    const preview = transfer.previewImport(db, userId, projectId, text);
    const token = randomUUID();
    pendingImports.clear();
    pendingImports.set(token, { text, fileName: basename(path), projectId });
    return { token, fileName: basename(path), ...preview };
  });
  handle('csv:import', (token, mapping) => {
    const pending = pendingImports.get(token);
    if (!pending) throw new AuthError('Choose the file again.');
    pendingImports.delete(token);
    return transfer.importTasks(db, uid(), pending.projectId, pending.text, mapping, pending.fileName);
  });

  // Settings > Backup: one-click backup, automatic backups and restore.
  registerBackupIpc({ db, app, handle, requireUser });

  // Every minute: due reminders, "due today"/"overdue" notices and date
  // automations. The signed-in user also gets a Windows notification.
  const tick = () => {
    try {
      const created = inbox.runDueChecks(db);
      const ran = automations.runDateAutomations(db);
      const mine = created.filter((n) => n.userId === currentUserId);
      if (mine.length && Notification.isSupported()) {
        for (const n of mine.slice(0, 3)) {
          const note = new Notification({ title: n.title, body: n.body ?? (n.type === 'reminder' ? 'Reminder' : 'Granite'), silent: false });
          note.on('click', () => {
            const win = BrowserWindow.getAllWindows()[0];
            if (!win) return;
            if (win.isMinimized()) win.restore();
            win.focus();
            if (n.entityType === 'timesheet') win.webContents.send('menu:command', { command: 'open-timesheet', payload: n.entityId });
            if (n.entityType === 'task') win.webContents.send('menu:command', { command: 'open-task', payload: n.entityId });
            else win.webContents.send('menu:command', { command: 'navigate', payload: 'inbox' });
          });
          note.show();
        }
      }
      if (created.length || ran) {
        for (const win of BrowserWindow.getAllWindows()) win.webContents.send('menu:command', { command: 'inbox-changed' });
      }
    } catch (err) {
      console.error(err);
    }
  };
  setTimeout(tick, 5000);
  setInterval(tick, 60 * 1000);

  return !!currentUserId;
}
