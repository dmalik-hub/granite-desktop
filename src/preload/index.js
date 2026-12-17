// The only bridge between the UI and the main process. The UI never gets
// direct access to Node, the file system or the database.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('granite', {
  app: {
    info: () => ipcRenderer.invoke('app:info')
  },
  db: {
    info: () => ipcRenderer.invoke('db:info')
  }
});
