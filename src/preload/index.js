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
    create: (input) => call('spaces:create', input)
  },
  /** Listen for native menu commands. Returns a function that stops listening. */
  onMenuCommand: (callback) => {
    const listener = (_event, message) => callback(message);
    ipcRenderer.on('menu:command', listener);
    return () => ipcRenderer.removeListener('menu:command', listener);
  }
});
