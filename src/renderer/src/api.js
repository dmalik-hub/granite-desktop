// Thin wrapper over window.granite (see src/preload/index.js).
// Each call returns the data or throws an Error with .field for form errors.
export async function call(fn, ...args) {
  if (!window.granite) throw new Error('The app bridge is not available. Start Granite with npm start.');
  const result = await fn(window.granite)(...args);
  if (!result?.ok) {
    const err = new Error(result?.error ?? 'Something went wrong.');
    err.field = result?.field;
    throw err;
  }
  return result.data;
}

export const api = {
  appInfo: () => call((g) => g.app.info),
  authState: () => call((g) => g.auth.state),
  setup: (input) => call((g) => g.auth.setup, input),
  signIn: (login, password) => call((g) => g.auth.signIn, login, password),
  signOut: () => call((g) => g.auth.signOut),
  changePassword: (input) => call((g) => g.auth.changePassword, input),
  users: () => call((g) => g.users.list),
  createUser: (input) => call((g) => g.users.create, input),
  updateUser: (id, patch) => call((g) => g.users.update, id, patch),
  setUserActive: (id, active) => call((g) => g.users.setActive, id, active),
  resetPassword: (id, input) => call((g) => g.users.resetPassword, id, input),
  roles: () => call((g) => g.roles.list),
  profile: () => call((g) => g.profile.get),
  updateProfile: (input) => call((g) => g.profile.update, input),
  accountProfile: () => call((g) => g.account.get),
  updateAccount: (input) => call((g) => g.account.update, input),
  spaceMembers: (spaceId) => call((g) => g.spaceMembers.list, spaceId),
  addSpaceMember: (spaceId, userId, level) => call((g) => g.spaceMembers.add, spaceId, userId, level),
  updateSpaceMember: (spaceId, userId, level) => call((g) => g.spaceMembers.update, spaceId, userId, level),
  removeSpaceMember: (spaceId, userId) => call((g) => g.spaceMembers.remove, spaceId, userId),
  backupState: () => call((g) => g.backup.state),
  updateBackup: (patch) => call((g) => g.backup.update, patch),
  chooseBackupFolder: () => call((g) => g.backup.chooseFolder),
  useDefaultBackupFolder: () => call((g) => g.backup.useDefaultFolder),
  openBackupFolder: () => call((g) => g.backup.openFolder),
  showBackup: (fileName) => call((g) => g.backup.show, fileName),
  runBackup: () => call((g) => g.backup.run),
  pickRestore: () => call((g) => g.backup.pickRestore),
  inspectBackup: (fileName) => call((g) => g.backup.inspect, fileName),
  restoreBackup: (token) => call((g) => g.backup.restore, token),
  appearance: () => call((g) => g.settings.appearance),
  setAppearance: (patch) => call((g) => g.settings.setAppearance, patch),
  sidebar: () => call((g) => g.workspace.sidebar),
  createSpace: (input) => call((g) => g.spaces.create, input),
  renameSpace: (id, name) => call((g) => g.spaces.rename, id, name),
  deleteSpace: (id) => call((g) => g.spaces.remove, id),
  createFolder: (input) => call((g) => g.folders.create, input),
  renameFolder: (id, name) => call((g) => g.folders.rename, id, name),
  deleteFolder: (id) => call((g) => g.folders.remove, id),
  createProject: (input) => call((g) => g.projects.create, input),
  renameProject: (id, name) => call((g) => g.projects.rename, id, name),
  deleteProject: (id) => call((g) => g.projects.remove, id),

  work: (scope) => call((g) => g.work.get, scope),
  task: (id) => call((g) => g.tasks.get, id),
  createTask: (input) => call((g) => g.tasks.create, input),
  updateTask: (id, patch) => call((g) => g.tasks.update, id, patch),
  deleteTask: (id) => call((g) => g.tasks.remove, id),

  addComment: (taskId, body) => call((g) => g.comments.add, taskId, body),
  editComment: (id, body) => call((g) => g.comments.edit, id, body),
  deleteComment: (id) => call((g) => g.comments.remove, id),

  createChecklist: (taskId, name) => call((g) => g.checklists.create, taskId, name),
  renameChecklist: (id, name) => call((g) => g.checklists.rename, id, name),
  deleteChecklist: (id) => call((g) => g.checklists.remove, id),
  addChecklistItem: (id, text) => call((g) => g.checklists.addItem, id, text),
  updateChecklistItem: (id, patch) => call((g) => g.checklists.updateItem, id, patch),
  deleteChecklistItem: (id) => call((g) => g.checklists.removeItem, id),

  addAttachments: (taskId) => call((g) => g.attachments.add, taskId),
  openAttachment: (id) => call((g) => g.attachments.open, id),
  showAttachment: (id) => call((g) => g.attachments.show, id),
  deleteAttachment: (id) => call((g) => g.attachments.remove, id),

  addDependency: (taskId, otherId, relation) => call((g) => g.dependencies.add, taskId, otherId, relation),
  removeDependency: (taskId, otherId) => call((g) => g.dependencies.remove, taskId, otherId),
  dependencyChoices: (taskId, query) => call((g) => g.dependencies.choices, taskId, query),

  createField: (input) => call((g) => g.fields.create, input),
  updateField: (id, patch) => call((g) => g.fields.update, id, patch),
  deleteField: (id) => call((g) => g.fields.remove, id),
  setFieldValue: (taskId, fieldId, value) => call((g) => g.fields.setValue, taskId, fieldId, value),

  setRecurrence: (taskId, input) => call((g) => g.recurrence.set, taskId, input),

  templates: (kind) => call((g) => g.templates.list, kind),
  saveTaskTemplate: (taskId, input) => call((g) => g.templates.saveTask, taskId, input),
  saveProjectTemplate: (projectId, input) => call((g) => g.templates.saveProject, projectId, input),
  createTaskFromTemplate: (id, input) => call((g) => g.templates.createTask, id, input),
  createProjectFromTemplate: (id, input) => call((g) => g.templates.createProject, id, input),
  renameTemplate: (id, name) => call((g) => g.templates.rename, id, name),
  deleteTemplate: (id) => call((g) => g.templates.remove, id),

  currentTimer: () => call((g) => g.time.current),
  startTimer: (taskId, description) => call((g) => g.time.start, taskId, description),
  stopTimer: () => call((g) => g.time.stop),
  taskTime: (taskId) => call((g) => g.time.task, taskId),
  addTime: (taskId, input) => call((g) => g.time.add, taskId, input),
  updateTime: (id, patch) => call((g) => g.time.update, id, patch),
  deleteTime: (id) => call((g) => g.time.remove, id),
  timesheet: (input) => call((g) => g.time.timesheet, input),

  goals: () => call((g) => g.goals.list),
  goal: (id) => call((g) => g.goals.get, id),
  createGoal: (input) => call((g) => g.goals.create, input),
  updateGoal: (id, patch) => call((g) => g.goals.update, id, patch),
  deleteGoal: (id) => call((g) => g.goals.remove, id),
  addTarget: (goalId, input) => call((g) => g.goals.addTarget, goalId, input),
  updateTarget: (id, patch) => call((g) => g.goals.updateTarget, id, patch),
  deleteTarget: (id) => call((g) => g.goals.removeTarget, id),
  goalTaskChoices: (query, includeIds) => call((g) => g.goals.taskChoices, query, includeIds),

  dashboards: () => call((g) => g.dashboards.list),
  dashboard: (id, filters) => call((g) => g.dashboards.get, id, filters),
  createDashboard: (input) => call((g) => g.dashboards.create, input),
  updateDashboard: (id, patch) => call((g) => g.dashboards.update, id, patch),
  deleteDashboard: (id) => call((g) => g.dashboards.remove, id),
  addWidget: (id, input) => call((g) => g.dashboards.addWidget, id, input),
  removeWidget: (id) => call((g) => g.dashboards.removeWidget, id),
  moveWidget: (id, step) => call((g) => g.dashboards.moveWidget, id, step),

  notifications: (filter) => call((g) => g.inbox.list, filter),
  updateNotification: (id, patch) => call((g) => g.inbox.update, id, patch),
  bulkNotifications: (action) => call((g) => g.inbox.bulk, action),
  replies: () => call((g) => g.inbox.replies),
  assignedComments: (done) => call((g) => g.inbox.assigned, done),
  resolveMention: (id, resolved) => call((g) => g.inbox.resolve, id, resolved),
  myTasks: () => call((g) => g.inbox.myTasks),
  createReminder: (input) => call((g) => g.reminders.create, input),
  updateReminder: (id, patch) => call((g) => g.reminders.update, id, patch),
  deleteReminder: (id) => call((g) => g.reminders.remove, id),

  docs: (filters) => call((g) => g.docs.list, filters),
  doc: (id) => call((g) => g.docs.get, id),
  createDoc: (input) => call((g) => g.docs.create, input),
  updateDoc: (id, patch) => call((g) => g.docs.update, id, patch),
  deleteDoc: (id) => call((g) => g.docs.remove, id),

  automations: (location) => call((g) => g.automations.list, location),
  createAutomation: (input) => call((g) => g.automations.create, input),
  updateAutomation: (id, patch) => call((g) => g.automations.update, id, patch),
  deleteAutomation: (id) => call((g) => g.automations.remove, id),

  search: (query, options) => call((g) => g.search.run, query, options),
  views: (scope) => call((g) => g.views.list, scope),
  saveView: (input) => call((g) => g.views.save, input),
  updateView: (id, patch) => call((g) => g.views.update, id, patch),
  deleteView: (id) => call((g) => g.views.remove, id),

  exportTasks: (scope) => call((g) => g.csv.exportTasks, scope),
  exportTime: (range) => call((g) => g.csv.exportTime, range),
  showExport: (fileName) => call((g) => g.csv.showExport, fileName),
  pickImport: (projectId) => call((g) => g.csv.pickImport, projectId),
  importTasks: (token, mapping) => call((g) => g.csv.import, token, mapping)
};
