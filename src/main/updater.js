// Help > Update app: checks GitHub Releases for a newer Granite, downloads it,
// installs it over the current copy (same folder) and restarts.
// Your data in %APPDATA%\Granite is not touched by updates.
import { app, dialog, shell } from 'electron';
import electronUpdater from 'electron-updater';

const RELEASES_URL = 'https://github.com/dmalik-hub/granite-desktop/releases';

let updater = null;
let busy = false;
let downloadedVersion = null;

function getUpdater() {
  if (!updater) {
    updater = electronUpdater.autoUpdater;
    updater.autoDownload = false; // we download right after the check, with progress
    updater.autoInstallOnAppQuit = true; // "Later" still installs when Granite closes
    updater.logger = console;
  }
  return updater;
}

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
  const onProgress = (p) => getWindow()?.setProgressBar(Math.max(0, Math.min(1, p.percent / 100)));
  try {
    const result = await u.checkForUpdates();
    if (!result?.isUpdateAvailable) {
      await show({ type: 'info', message: "You're up to date.", detail: `Granite ${app.getVersion()} is the latest version.` });
      return;
    }

    const next = result.updateInfo.version;
    // Don't wait for this dialog: the download starts straight away.
    show({
      type: 'info',
      message: `Downloading Granite ${next}…`,
      detail: `You have ${app.getVersion()}. You can keep working; progress shows on the taskbar icon and Granite will ask to restart when the update is ready.`
    });

    u.on('download-progress', onProgress);
    await u.downloadUpdate();
    downloadedVersion = next;
    await offerRestart(show, next);
  } catch (err) {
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
