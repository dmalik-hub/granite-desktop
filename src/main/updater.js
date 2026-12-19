// Help > Update app: checks GitHub Releases for a newer Granite, downloads it,
// installs it over the current copy (same folder) and restarts.
// Your data in %APPDATA%\Granite is not touched by updates.
import { app, dialog, ipcMain, shell } from 'electron';
import electronUpdater from 'electron-updater';
import { CancellationToken } from 'builder-util-runtime';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const RELEASES_URL = 'https://github.com/dmalik-hub/granite-desktop/releases';

let updater = null;
let busy = false;
let downloadedVersion = null;
let cancelToken = null;

/**
 * Writes the updater's messages to %APPDATA%\Granite\logs\updater.log as
 * well as the console, so a slow or failed update can be looked into later.
 */
function fileLogger() {
  const write = (level, args) => {
    const line = `${new Date().toISOString()} ${level} ${args.map((a) => (a instanceof Error ? a.stack : String(a))).join(' ')}\n`;
    try {
      const dir = app.getPath('logs');
      mkdirSync(dir, { recursive: true });
      appendFileSync(join(dir, 'updater.log'), line);
    } catch {
      // logging must never break an update
    }
  };
  return {
    info: (...a) => (console.log(...a), write('INFO', a)),
    warn: (...a) => (console.warn(...a), write('WARN', a)),
    error: (...a) => (console.error(...a), write('ERROR', a)),
    debug: () => {}
  };
}

function getUpdater() {
  if (!updater) {
    updater = electronUpdater.autoUpdater;
    updater.autoDownload = false; // we download right after the check, with progress
    updater.autoInstallOnAppQuit = true; // "Later" still installs when Granite closes
    updater.logger = fileLogger();
    // GitHub can't serve many byte ranges in one request, so a "differential"
    // update becomes hundreds of small sequential requests (each redirected to
    // GitHub's file storage). That is far slower than one plain download of the
    // installer, so always download the whole file.
    updater.disableDifferentialDownload = true;
    updater.disableWebInstaller = true;
  }
  return updater;
}

/** Progress and status for the in-app download panel. */
function sendStatus(getWindow, status) {
  const win = getWindow();
  if (win && !win.isDestroyed()) win.webContents.send('update:status', status);
}

ipcMain.handle('update:cancel', () => {
  cancelToken?.cancel();
  return true;
});

/** Short, plain-English reason for a failed check or download. */
export function describeUpdateError(err) {
  const text = String(err?.message || err || '');
  if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|net::ERR_/i.test(text)) {
    return 'Granite could not reach GitHub. Check your internet connection and try again.';
  }
  if (/404|latest\.yml|No published versions/i.test(text)) {
    return 'No installable release was found on GitHub yet.';
  }
  return 'The update could not be completed.';
}

/**
 * Runs the whole update from the menu: check, download, then offer to restart.
 * @param {() => Electron.BrowserWindow | null} getWindow
 */
export async function runUpdateFromMenu(getWindow) {
  const win = getWindow();
  const show = (options) => dialog.showMessageBox(win, { title: 'Update Granite', ...options });

  if (!app.isPackaged) {
    await show({
      type: 'info',
      message: 'Updates work in the installed app.',
      detail: `You are running Granite ${app.getVersion()} from source. Install Granite with the Setup .exe from the releases page to get one-click updates.`,
      buttons: ['OK', 'Open releases page'],
      defaultId: 0,
      cancelId: 0
    }).then(({ response }) => response === 1 && shell.openExternal(RELEASES_URL));
    return;
  }

  if (downloadedVersion) return offerRestart(show, downloadedVersion);
  if (busy) {
    await show({ type: 'info', message: 'An update is already downloading.', detail: 'Granite will tell you when it is ready.' });
    return;
  }

  const u = getUpdater();
  busy = true;
  let next = null;
  let lastSent = 0;
  const onProgress = (p) => {
    getWindow()?.setProgressBar(Math.max(0, Math.min(1, p.percent / 100)));
    const now = Date.now();
    if (now - lastSent < 250 && p.percent < 100) return; // a few updates a second is enough
    lastSent = now;
    sendStatus(getWindow, {
      state: 'downloading',
      version: next,
      percent: p.percent,
      transferred: p.transferred,
      total: p.total,
      bytesPerSecond: p.bytesPerSecond
    });
  };
  try {
    const result = await u.checkForUpdates();
    if (!result?.isUpdateAvailable) {
      await show({ type: 'info', message: "You're up to date.", detail: `Granite ${app.getVersion()} is the latest version.` });
      return;
    }

    next = result.updateInfo.version;
    const total = result.updateInfo.files?.[0]?.size ?? 0;
    // The download panel in the window shows progress and speed; no dialog
    // here, so Granite stays usable while it downloads.
    sendStatus(getWindow, { state: 'downloading', version: next, percent: 0, transferred: 0, total, bytesPerSecond: 0 });

    u.on('download-progress', onProgress);
    cancelToken = new CancellationToken();
    const started = Date.now();
    await u.downloadUpdate(cancelToken);
    downloadedVersion = next;
    u.logger.info(`[granite] downloaded ${next} in ${Math.round((Date.now() - started) / 1000)} s`);
    sendStatus(getWindow, { state: 'downloaded', version: next });
    await offerRestart(show, next);
  } catch (err) {
    if (err?.name === 'CancellationError' || cancelToken?.cancelled) {
      sendStatus(getWindow, { state: 'cancelled', version: next });
      return;
    }
    sendStatus(getWindow, { state: 'error', version: next, message: describeUpdateError(err) });
    console.error('[updater]', err);
    const { response } = await show({
      type: 'error',
      message: describeUpdateError(err),
      detail: 'You can also download the latest Setup .exe from the releases page.',
      buttons: ['OK', 'Open releases page'],
      defaultId: 0,
      cancelId: 0
    });
    if (response === 1) shell.openExternal(RELEASES_URL);
  } finally {
    u.removeListener('download-progress', onProgress);
    cancelToken = null;
    getWindow()?.setProgressBar(-1);
    busy = false;
  }
}

async function offerRestart(show, version) {
  const { response } = await show({
    type: 'info',
    message: `Granite ${version} is ready to install.`,
    detail: 'Restart now to finish updating. If you choose Later, it installs the next time you close Granite.',
    buttons: ['Restart now', 'Later'],
    defaultId: 0,
    cancelId: 1
  });
  if (response === 0) {
    // Silent install into the same folder, then start Granite again.
    setImmediate(() => getUpdater().quitAndInstall(true, true));
  }
}
