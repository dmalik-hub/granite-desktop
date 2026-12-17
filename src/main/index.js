import { app, BrowserWindow, ipcMain, shell } from 'electron';
import { join } from 'node:path';
import { openDatabase, getDatabaseInfo } from './db/index.js';

let db;
let dbPath;

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 600,
    title: 'Granite',
    backgroundColor: '#161616',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  win.once('ready-to-show', () => win.show());

  // Granite is offline: never navigate the app window to an outside page.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    win.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    win.loadFile(join(import.meta.dirname, '../renderer/index.html'));
  }
}

app.whenReady().then(() => {
  // The database lives in the user's app data folder,
  // e.g. C:\Users\<you>\AppData\Roaming\Granite\granite.db
  dbPath = join(app.getPath('userData'), 'granite.db');
  db = openDatabase(dbPath);

  ipcMain.handle('db:info', () => getDatabaseInfo(db, dbPath));
  ipcMain.handle('app:info', () => ({ name: app.getName(), version: app.getVersion() }));

  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('will-quit', () => {
  db?.close();
});
