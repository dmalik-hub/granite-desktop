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
  dependencies: {
    add: (taskId, otherId, relation) => call('dependencies:add', taskId, otherId, relation),
    remove: (taskId, otherId) => call('dependencies:remove', taskId, otherId),
    choices: (taskId, query) => call('dependencies:choices', taskId, query)
  },
  fields: {
    create: (input) => call('fields:create', input),
    update: (id, patch) => call('fields:update', id, patch),
    remove: (id) => call('fields:delete', id),
    setValue: (taskId, fieldId, value) => call('fields:setValue', taskId, fieldId, value)
  },
  recurrence: {
    set: (taskId, input) => call('recurrence:set', taskId, input)
  },
  templates: {
    list: (kind) => call('templates:list', kind),
    saveTask: (taskId, input) => call('templates:saveTask', taskId, input),
    saveProject: (projectId, input) => call('templates:saveProject', projectId, input),
    createTask: (id, input) => call('templates:createTask', id, input),
    createProject: (id, input) => call('templates:createProject', id, input),
    rename: (id, name) => call('templates:rename', id, name),
    remove: (id) => call('templates:delete', id)
  },
  time: {
    current: () => call('time:current'),
    start: (taskId, description) => call('time:start', taskId, description),
    stop: () => call('time:stop'),
    task: (taskId) => call('time:task', taskId),
    add: (taskId, input) => call('time:add', taskId, input),
    update: (id, patch) => call('time:update', id, patch),
    remove: (id) => call('time:delete', id),
    timesheet: (input) => call('time:timesheet', input)
  },
  goals: {
    list: () => call('goals:list'),
    get: (id) => call('goals:get', id),
    create: (input) => call('goals:create', input),
    update: (id, patch) => call('goals:update', id, patch),
    remove: (id) => call('goals:delete', id),
    addTarget: (goalId, input) => call('goals:addTarget', goalId, input),
    updateTarget: (id, patch) => call('goals:updateTarget', id, patch),
    removeTarget: (id) => call('goals:deleteTarget', id),
    taskChoices: (query, includeIds) => call('goals:taskChoices', query, includeIds)
  },
  dashboards: {
    list: () => call('dashboards:list'),
    get: (id, filters) => call('dashboards:get', id, filters),
    create: (input) => call('dashboards:create', input),
    update: (id, patch) => call('dashboards:update', id, patch),
    remove: (id) => call('dashboards:delete', id),
    addWidget: (id, input) => call('dashboards:addWidget', id, input),
    removeWidget: (id) => call('dashboards:removeWidget', id),
    moveWidget: (id, step) => call('dashboards:moveWidget', id, step)
  },
  /** Listen for native menu commands. Returns a function that stops listening. */
  onMenuCommand: (callback) => {
    const listener = (_event, message) => callback(message);
    ipcRenderer.on('menu:command', listener);
    return () => ipcRenderer.removeListener('menu:command', listener);
  }
});
