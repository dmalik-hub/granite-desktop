// Native menu bar: File, Edit, View, Help, About.
// Items that need a signed-in user are disabled on the login screen.
import { app, dialog, Menu, shell } from 'electron';

const RELEASES_URL = 'https://github.com/dmalik-hub/granite-desktop/releases';

/**
 * @param {object} opts
 * @param {() => Electron.BrowserWindow | null} opts.getWindow
 * @param {boolean} opts.signedIn
 * @param {string} opts.dbPath
 */
export function buildMenu({ getWindow, signedIn, dbPath }) {
  const send = (command, payload) => getWindow()?.webContents.send('menu:command', { command, payload });
  const isMac = process.platform === 'darwin';

  const template = [
    {
      label: '&File',
      submenu: [
        { label: 'New space…', accelerator: 'CmdOrCtrl+Shift+N', enabled: signedIn, click: () => send('new-space') },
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
        {
          label: 'Update app…',
          click: async () => {
            // Placeholder until step 4 adds electron-updater.
            const { response } = await dialog.showMessageBox(getWindow(), {
              type: 'info',
              title: 'Update Granite',
              message: 'Automatic updates are not set up yet.',
              detail:
                `You are on version ${app.getVersion()}. In-app updates arrive in a later version. ` +
                'Until then, new versions are published on GitHub.',
              buttons: ['OK', 'Open releases page'],
              defaultId: 0,
              cancelId: 0
            });
            if (response === 1) shell.openExternal(RELEASES_URL);
          }
        },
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
          click: () =>
            dialog.showMessageBox(getWindow(), {
              type: 'info',
              title: 'About Granite',
              message: `Granite ${app.getVersion()}`,
              detail: [
                'Offline project and marketing organizer.',
                '',
                `Electron ${process.versions.electron}`,
                `Chromium ${process.versions.chrome}`,
                `Node.js ${process.versions.node}`,
                '',
                `Data: ${dbPath}`
              ].join('\n'),
              buttons: ['OK']
            })
        }
      ]
    }
  ];

  return Menu.buildFromTemplate(template);
}
