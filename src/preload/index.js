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
    signOut: () => call('auth:signOut'),
    changePassword: (input) => call('auth:changePassword', input)
  },
  users: {
    list: () => call('users:list'),
    create: (input) => call('users:create', input),
    update: (id, patch) => call('users:update', id, patch),
    setActive: (id, active) => call('users:setActive', id, active),
    resetPassword: (id, input) => call('users:resetPassword', id, input)
  },
  roles: {
    list: () => call('roles:list')
  },
  profile: {
    get: () => call('profile:get'),
    update: (input) => call('profile:update', input)
  },
  account: {
    get: () => call('account:get'),
    update: (input) => call('account:update', input)
  },
  spaceMembers: {
    list: (spaceId) => call('spaceMembers:list', spaceId),
    add: (spaceId, userId, level) => call('spaceMembers:add', spaceId, userId, level),
    update: (spaceId, userId, level) => call('spaceMembers:update', spaceId, userId, level),
    remove: (spaceId, userId) => call('spaceMembers:remove', spaceId, userId)
  },
  backup: {
    state: () => call('backup:state'),
    update: (patch) => call('backup:update', patch),
    chooseFolder: () => call('backup:chooseFolder'),
    useDefaultFolder: () => call('backup:useDefaultFolder'),
    openFolder: () => call('backup:openFolder'),
    show: (fileName) => call('backup:show', fileName),
    run: () => call('backup:run'),
    pickRestore: () => call('backup:pickRestore'),
    inspect: (fileName) => call('backup:inspect', fileName),
    restore: (token) => call('backup:restore', token)
  },
  settings: {
    appearance: () => call('settings:appearance'),
    setAppearance: (patch) => call('settings:setAppearance', patch)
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
  clients: {
    list: () => call('clients:list'),
    get: (id) => call('clients:get', id),
    create: (input) => call('clients:create', input),
    update: (id, input) => call('clients:update', id, input),
    setArchived: (id, archived) => call('clients:setArchived', id, archived),
    remove: (id) => call('clients:delete', id),
    addContact: (id, input) => call('clients:addContact', id, input),
    updateContact: (id, input) => call('clients:updateContact', id, input),
    removeContact: (id) => call('clients:deleteContact', id),
    choices: () => call('clients:choices'),
    linkChoices: (id) => call('clients:linkChoices', id),
    ofPlace: (place) => call('clients:ofPlace', place),
    setPlace: (place, clientId) => call('clients:setPlace', place, clientId),
    billing: (id) => call('clients:billing', id),
    updateBilling: (id, input) => call('clients:updateBilling', id, input)
  },
  invoices: {
    list: (clientId) => call('invoices:list', clientId),
    unbilled: () => call('invoices:unbilled'),
    preview: (clientId, options) => call('invoices:preview', clientId, options),
    get: (id) => call('invoices:get', id),
    create: (clientId, options) => call('invoices:create', clientId, options),
    update: (id, patch) => call('invoices:update', id, patch),
    addLine: (id, input) => call('invoices:addLine', id, input),
    updateLine: (lineId, input) => call('invoices:updateLine', lineId, input),
    removeLine: (lineId) => call('invoices:removeLine', lineId),
    issue: (id, input) => call('invoices:issue', id, input),
    markPaid: (id, paidOn) => call('invoices:markPaid', id, paidOn),
    markUnpaid: (id) => call('invoices:markUnpaid', id),
    makeVoid: (id) => call('invoices:void', id),
    remove: (id) => call('invoices:delete', id),
    export: (id) => call('invoices:export', id)
  },
  reports: {
    client: (clientId, options) => call('reports:client', clientId, options),
    exportClient: (clientId, options) => call('reports:exportClient', clientId, options)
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
    start: (taskId, input) => call('time:start', taskId, input),
    continueEntry: (id) => call('time:continue', id),
    stop: () => call('time:stop'),
    panel: (taskId) => call('time:panel', taskId),
    taskChoices: (query) => call('time:taskChoices', query),
    add: (taskId, input) => call('time:add', taskId, input),
    update: (id, patch) => call('time:update', id, patch),
    remove: (ids) => call('time:delete', ids),
    deleted: () => call('time:deleted'),
    restore: (id) => call('time:restore', id),
    setEstimate: (taskId, personId, minutes) => call('time:setEstimate', taskId, personId, minutes),
    setCapacity: (personId, minutes) => call('time:setCapacity', personId, minutes),
    report: (options) => call('time:report', options),
    settings: () => call('time:settings'),
    updateSettings: (patch) => call('time:updateSettings', patch),
    setSubmitter: (personId, approverIds) => call('time:setSubmitter', personId, approverIds),
    removeSubmitter: (personId) => call('time:removeSubmitter', personId),
    addDayOff: (input) => call('time:addDayOff', input),
    removeDayOff: (day) => call('time:removeDayOff', day),
    renameLabel: (id, name) => call('time:renameLabel', id, name),
    deleteLabel: (id) => call('time:deleteLabel', id),
    space: (id) => call('time:space', id),
    updateSpace: (id, input) => call('time:updateSpace', id, input)
  },
  timesheets: {
    get: (input) => call('timesheets:get', input),
    pages: () => call('timesheets:pages'),
    team: (input) => call('timesheets:team', input),
    submit: (week, comment) => call('timesheets:submit', week, comment),
    withdraw: (week) => call('timesheets:withdraw', week),
    review: (ids, action, comment) => call('timesheets:review', ids, action, comment),
    comment: (id, body) => call('timesheets:comment', id, body),
    approvals: (filters) => call('timesheets:approvals', filters)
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
  inbox: {
    list: (filter) => call('inbox:list', filter),
    update: (id, patch) => call('inbox:update', id, patch),
    bulk: (action) => call('inbox:bulk', action),
    replies: () => call('inbox:replies'),
    assigned: (done) => call('inbox:assigned', done),
    resolve: (id, resolved) => call('inbox:resolve', id, resolved),
    myTasks: () => call('inbox:myTasks')
  },
  reminders: {
    create: (input) => call('reminders:create', input),
    update: (id, patch) => call('reminders:update', id, patch),
    remove: (id) => call('reminders:delete', id)
  },
  docs: {
    list: (filters) => call('docs:list', filters),
    get: (id) => call('docs:get', id),
    create: (input) => call('docs:create', input),
    update: (id, patch) => call('docs:update', id, patch),
    remove: (id) => call('docs:delete', id)
  },
  automations: {
    list: (location) => call('automations:list', location),
    create: (input) => call('automations:create', input),
    update: (id, patch) => call('automations:update', id, patch),
    remove: (id) => call('automations:delete', id)
  },
  search: {
    run: (query, options) => call('search:run', query, options)
  },
  views: {
    list: (scope) => call('views:list', scope),
    save: (input) => call('views:save', input),
    update: (id, patch) => call('views:update', id, patch),
    remove: (id) => call('views:delete', id)
  },
  csv: {
    exportTasks: (scope) => call('csv:exportTasks', scope),
    exportTime: (range) => call('csv:exportTime', range),
    showExport: (fileName) => call('csv:showExport', fileName),
    pickImport: (projectId) => call('csv:pickImport', projectId),
    import: (token, mapping) => call('csv:import', token, mapping)
  },
  updates: {
    cancel: () => ipcRenderer.invoke('update:cancel'),
    /** Download progress from Help > Update app. Returns a function that stops listening. */
    onStatus: (callback) => {
      const listener = (_event, status) => callback(status);
      ipcRenderer.on('update:status', listener);
      return () => ipcRenderer.removeListener('update:status', listener);
    }
  },
  /** Listen for native menu commands. Returns a function that stops listening. */
  onMenuCommand: (callback) => {
    const listener = (_event, message) => callback(message);
    ipcRenderer.on('menu:command', listener);
    return () => ipcRenderer.removeListener('menu:command', listener);
  }
});
