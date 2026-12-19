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
  dbInfo: () => call((g) => g.db.info),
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
  deleteTemplate: (id) => call((g) => g.templates.remove, id)
};
