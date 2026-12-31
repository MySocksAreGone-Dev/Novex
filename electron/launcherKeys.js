// Electron wiring for the launcher signing key and per-launch tokens (see docs/launcher-token.md).
import { app, safeStorage } from 'electron';
import { secureStorageAvailable } from './secureStore.js';
import { createLauncherToken, loadOrCreateLauncherKey } from './launcherToken.js';

let keyPromise;

async function secureCodec() {
    if (!await secureStorageAvailable()) return null;
    return {
        encrypt: value => safeStorage.encryptStringAsync(value),
        decrypt: async value => (await safeStorage.decryptStringAsync(value)).result
    };
}

function launcherKey() {
    keyPromise ||= (async () => loadOrCreateLauncherKey(app.getPath('userData'), await secureCodec()))()
        .catch(error => { keyPromise = null; throw error; });
    return keyPromise;
}

/** Creates a fresh signed token. `onCreated` receives only the public key, on first key creation. */
export async function issueLauncherToken({ onCreated } = {}) {
    const key = await launcherKey();
    if (key.created) { key.created = false; onCreated?.(key.publicKeyBase64); }
    return createLauncherToken(key.privateKey);
}
