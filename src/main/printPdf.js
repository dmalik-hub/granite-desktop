// Saves a client progress report or an invoice as a PDF. A hidden window opens
// the same UI at #print=..., which shows only that document in Carbon's White
// theme (renderer print/PrintView.jsx), and Chromium prints it to PDF.
// The document's data comes through the normal, access-checked IPC calls.
import { BrowserWindow } from 'electron';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AuthError } from './services/auth.js';

// Countries whose standard paper is US Letter in Unicode CLDR
// (supplemental/measurementData, paperSize "US-Letter"); all others use A4.
const LETTER = new Set(['BZ', 'CA', 'CL', 'CO', 'CR', 'GT', 'MX', 'NI', 'PA', 'PH', 'PR', 'SV', 'US', 'VE']);
// Paper widths in CSS pixels, less the 32px ($spacing-07) side margins that
// @page sets in styles.scss. The chart measures itself on screen before
// printing, so the window has to be as wide as the printed content.
const CONTENT_WIDTH = { A4: 794 - 64, Letter: 816 - 64 };
const TIMEOUT = 60_000;

export const paperFor = (countryCode) => (LETTER.has(countryCode) ? 'Letter' : 'A4');

export async function renderPdf({ request, countryCode }) {
  const pageSize = paperFor(countryCode);
  const win = new BrowserWindow({
    show: false,
    width: CONTENT_WIDTH[pageSize],
    height: 900,
    useContentSize: true,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false
    }
  });
  let timer;
  try {
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event) => event.preventDefault());
    const hash = `print=${encodeURIComponent(JSON.stringify(request))}`;
    const work = async () => {
      if (process.env.ELECTRON_RENDERER_URL) await win.loadURL(`${process.env.ELECTRON_RENDERER_URL}#${hash}`);
      else await win.loadFile(join(import.meta.dirname, '../renderer/index.html'), { hash });
      // Resolves once the document, its fonts and any chart are drawn.
      await win.webContents.executeJavaScript('window.granitePrintReady');
      return win.webContents.printToPDF({ pageSize, printBackground: true, generateTaggedPDF: true });
    };
    const late = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('The document took too long to draw.')), TIMEOUT);
    });
    return await Promise.race([work(), late]);
  } finally {
    clearTimeout(timer);
    win.destroy();
  }
}

export async function savePdf(filePath, input) {
  const pdf = await renderPdf(input);
  try {
    await writeFile(filePath, pdf);
  } catch (err) {
    if (['EBUSY', 'EPERM', 'EACCES'].includes(err.code)) {
      throw new AuthError('The file could not be saved. If it is open in another program, close it and try again, or choose another folder.');
    }
    throw err;
  }
}
