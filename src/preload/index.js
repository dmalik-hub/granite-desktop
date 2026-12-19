// The only bridge between the UI and the main process. The UI never gets
// direct access to Node, the file system or the database.
// Every call resolves to { ok: true, data } or { ok: false, error, field }.
const { contextBridge, ipcRenderer } = require('electron');

const call = (channel, ...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('granite', {
  app: {
    info: () => call('app:info')
  },
  auth: {
    state: () => call('auth:state'),
    setup: (input) => call('auth:setup', input),
    signIn: (login, password) => call('auth:signIn', login, password),
    signOut: () => call('auth:signOut')
  },
  db: {
    info: () => call('db:info')
  },
  workspace: {
    sidebar: () => call('workspace:sidebar')
  },
  spaces: {
    create: (input) => call('spaces:create', input),
    rename: (id, name) => call('spaces:rename', id, name),
    remove: (id) => call('spaces:delete', id)
  },
  folders: {
    create: (input) => call('folders:create', input),
    rename: (id, name) => call('folders:rename', id, name),
    remove: (id) => call('folders:delete', id)
  },
  projects: {
    create: (input) => call('projects:create', input),
    rename: (id, name) => call('projects:rename', id, name),
    remove: (id) => call('projects:delete', id)
  },
  work: {
    get: (scope) => call('work:get', scope)
  },
  tasks: {
    get: (id) => call('tasks:get', id),
    create: (input) => call('tasks:create', input),
    update: (id, patch) => call('tasks:update', id, patch),
    remove: (id) => call('tasks:delete', id)
  },
  comments: {
    add: (taskId, body) => call('comments:add', taskId, body),
    edit: (id, body) => call('comments:edit', id, body),
    remove: (id) => call('comments:delete', id)
  },
  checklists: {
    create: (taskId, name) => call('checklists:create', taskId, name),
    rename: (id, name) => call('checklists:rename', id, name),
    remove: (id) => call('checklists:delete', id),
    addItem: (id, text) => call('checklists:addItem', id, text),
    updateItem: (id, patch) => call('checklists:updateItem', id, patch),
    removeItem: (id) => call('checklists:deleteItem', id)
  },
  attachments: {
    add: (taskId) => call('attachments:add', taskId),
    open: (id) => call('attachments:open', id),
    show: (id) => call('attachments:show', id),
    remove: (id) => call('attachments:delete', id)
  },
  /** Listen for native menu commands. Returns a function that stops listening. */
  onMenuCommand: (callback) => {
    const listener = (_event, message) => callback(message);
    ipcRenderer.on('menu:command', listener);
    return () => ipcRenderer.removeListener('menu:command', listener);
  }
});
