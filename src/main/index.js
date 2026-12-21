import { app, BrowserWindow, Menu, shell } from 'electron';
import { join } from 'node:path';
import { getDatabaseInfo, openDatabase } from './db/index.js';
import { registerIpc } from './ipc.js';
import { buildMenu } from './menu.js';
import { createSessionStore } from './sessionStore.js';
import { applyPendingRestore } from './backup.js';

let db;
let dbPath;
let mainWindow = null;

function setMenu(signedIn) {
  Menu.setApplicationMenu(buildMenu({ getWindow: () => mainWindow, signedIn, getDbInfo: () => getDatabaseInfo(db, dbPath) }));
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 640,
    title: 'Granite',
    backgroundColor: '#f4f4f4',
    // The installed app takes its icon from Granite.exe; this covers running from source.
    ...(app.isPackaged ? {} : { icon: join(app.getAppPath(), 'build', 'icon.png') }),
    show: false,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Granite is offline: never navigate the app window to an outside page.
  // Web links open in the browser, and email links in the PC's email app.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('mailto:')) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== mainWindow.webContents.getURL()) event.preventDefault();
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    mainWindow.loadFile(join(import.meta.dirname, '../renderer/index.html'));
  }
}

// One Granite window at a time; a second launch focuses the first.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  // Windows uses this id for notifications; it matches appId in electron-builder.yml.
  app.setAppUserModelId('com.dmalikhub.granite');

  app.whenReady().then(() => {
    // The database lives in the user's app data folder,
    // e.g. C:\Users\<you>\AppData\Roaming\Granite\granite.db
    // A restore chosen in Settings > Backup is put in place before the database opens.
    try {
      applyPendingRestore(app.getPath('userData'));
    } catch (err) {
      console.error('Restore could not be finished', err);
    }
    dbPath = join(app.getPath('userData'), 'granite.db');
    db = openDatabase(dbPath);

    const signedIn = registerIpc({
      db,
      app,
      onAuthChange: setMenu,
      sessionStore: createSessionStore(app.getPath('userData'))
    });
    setMenu(signedIn);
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
}
