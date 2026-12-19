// Keeps the remembered sign-in token in the user's app data folder, encrypted
// with the operating system's key store (DPAPI on Windows). If the OS can't
// encrypt, nothing is saved and Granite asks you to sign in at each start.
import { safeStorage } from 'electron';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function createSessionStore(userDataPath) {
  const file = join(userDataPath, 'session.bin');
  return {
    read() {
      try {
        if (!safeStorage.isEncryptionAvailable()) return null;
        return safeStorage.decryptString(readFileSync(file));
      } catch {
        return null;
      }
    },
    write(token) {
      if (!safeStorage.isEncryptionAvailable()) return;
      writeFileSync(file, safeStorage.encryptString(token));
    },
    clear() {
      rmSync(file, { force: true });
    }
  };
}
