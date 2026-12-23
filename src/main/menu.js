// Native menu bar: File, Edit, View, Help, About.
// Items that need a signed-in user are disabled on the login screen.
import { app, dialog, Menu, shell } from 'electron';
import { runUpdateFromMenu } from './updater.js';

/**
 * @param {object} opts
 * @param {() => Electron.BrowserWindow | null} opts.getWindow
 * @param {boolean} opts.signedIn
 * @param {() => {path: string, schemaVersion: number, sqliteVersion: string}} opts.getDbInfo
 */
export function buildMenu({ getWindow, signedIn, getDbInfo }) {
  const send = (command, payload) => getWindow()?.webContents.send('menu:command', { command, payload });
  const isMac = process.platform === 'darwin';

  const template = [
    {
      label: '&File',
      submenu: [
        { label: 'New space…', accelerator: 'CmdOrCtrl+Shift+N', enabled: signedIn, click: () => send('new-space') },
        { label: 'Track time…', accelerator: 'CmdOrCtrl+T', enabled: signedIn, click: () => send('track-time') },
        { label: 'Templates', enabled: signedIn, click: () => send('navigate', 'templates') },
        { type: 'separator' },
        { label: 'Export all tasks to CSV…', enabled: signedIn, click: () => send('export-tasks') },
        { label: 'Export time entries to CSV…', enabled: signedIn, click: () => send('export-time') },
        { type: 'separator' },
        { label: 'Backup and restore…', enabled: signedIn, click: () => send('open-backup') },
        { type: 'separator' },
        { label: 'Settings', accelerator: 'CmdOrCtrl+,', enabled: signedIn, click: () => send('navigate', 'settings') },
        { label: 'Sign out', enabled: signedIn, click: () => send('sign-out') },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit', label: 'Exit' }
      ]
    },
    {
      label: '&Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'delete' },
        { type: 'separator' },
        { role: 'selectAll' }
      ]
    },
    {
      label: '&View',
      submenu: [
        { label: 'Home', accelerator: 'CmdOrCtrl+1', enabled: signedIn, click: () => send('navigate', 'home') },
        { label: 'Inbox', accelerator: 'CmdOrCtrl+2', enabled: signedIn, click: () => send('navigate', 'inbox') },
        { label: 'My Tasks', accelerator: 'CmdOrCtrl+3', enabled: signedIn, click: () => send('navigate', 'my-tasks') },
        { label: 'Dashboards', accelerator: 'CmdOrCtrl+4', enabled: signedIn, click: () => send('navigate', 'dashboards') },
        { label: 'Docs', accelerator: 'CmdOrCtrl+5', enabled: signedIn, click: () => send('navigate', 'docs') },
        { label: 'Clients', accelerator: 'CmdOrCtrl+6', enabled: signedIn, click: () => send('navigate', 'clients') },
        { label: 'Search', accelerator: 'CmdOrCtrl+K', enabled: signedIn, click: () => send('focus-search') },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        { role: 'reload' }
      ]
    },
    {
      label: '&Help',
      submenu: [
        { label: 'Granite manual', accelerator: 'F1', enabled: signedIn, click: () => send('open-manual') },
        { type: 'separator' },
        { label: 'Update app…', click: () => runUpdateFromMenu(getWindow) },
        { type: 'separator' },
        { label: 'Open data folder', click: () => shell.openPath(app.getPath('userData')) },
        { role: 'toggleDevTools', label: 'Developer tools' }
      ]
    },
    {
      label: '&About',
      submenu: [
        {
          label: 'About Granite',
          click: () => {
            const info = getDbInfo();
            return dialog.showMessageBox(getWindow(), {
              type: 'info',
              title: 'About Granite',
              message: `Granite ${app.getVersion()}`,
              detail: [
                `Electron ${process.versions.electron}`,
                `Chromium ${process.versions.chrome}`,
                `Node.js ${process.versions.node}`,
                '',
                'Database',
                `File: ${info.path}`,
                `Schema version: ${info.schemaVersion}`,
                `SQLite ${info.sqliteVersion}`
              ].join('\n'),
              buttons: ['OK']
            });
          }
        }
      ]
    }
  ];

  return Menu.buildFromTemplate(template);
}
