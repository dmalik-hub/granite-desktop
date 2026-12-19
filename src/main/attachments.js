// Task attachments: files are copied into the app data folder so they stay
// with the database (e.g. %APPDATA%\Granite\attachments\<task id>\...).
import { copyFile, mkdir, rm, stat } from 'node:fs/promises';
import { basename, extname, join, normalize, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { AuthError } from './services/auth.js';
import { canAttach, deleteAttachment, getAttachment, recordAttachment } from './services/work.js';

const MAX_BYTES = 200 * 1024 * 1024;

const MIME = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.pdf': 'application/pdf', '.txt': 'text/plain', '.csv': 'text/csv', '.md': 'text/markdown',
  '.doc': 'application/msword', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.zip': 'application/zip', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg'
};

/** Resolves a stored relative path inside root, refusing anything that escapes it. */
export function resolveStored(root, storedPath) {
  const full = normalize(join(root, storedPath));
  if (!full.startsWith(normalize(root) + sep)) throw new AuthError('That file is not in the attachments folder.');
  return full;
}

/** Copies files the user picked into the attachments folder and records them. */
export async function addAttachments(db, userId, root, taskId, paths) {
  canAttach(db, userId, taskId);
  const added = [];
  for (const source of paths) {
    const info = await stat(source);
    if (!info.isFile()) continue;
    if (info.size > MAX_BYTES) throw new AuthError(`${basename(source)} is larger than 200 MB.`);
    const id = randomUUID();
    const fileName = basename(source);
    const storedPath = join(taskId, `${id}${extname(fileName).toLowerCase()}`);
    const target = resolveStored(root, storedPath);
    await mkdir(join(root, taskId), { recursive: true });
    await copyFile(source, target);
    recordAttachment(db, userId, taskId, {
      id, fileName, storedPath, size: info.size, mimeType: MIME[extname(fileName).toLowerCase()] ?? null
    });
    added.push(id);
  }
  return added;
}

export function attachmentPath(db, userId, root, attachmentId) {
  return resolveStored(root, getAttachment(db, userId, attachmentId).storedPath);
}

export async function removeAttachment(db, userId, root, attachmentId) {
  const a = deleteAttachment(db, userId, attachmentId);
  await rm(resolveStored(root, a.storedPath), { force: true });
  return true;
}

/** Deletes the files of a deleted task (the database rows are already gone). */
export async function removeFiles(root, storedPaths) {
  for (const p of storedPaths) await rm(resolveStored(root, p), { force: true }).catch(() => {});
}
