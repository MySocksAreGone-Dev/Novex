// Launcher-signed activation tokens. Format spec: docs/launcher-token.md.
// Changing field names, field order or encodings breaks mods that verify tokens.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { assertNoSymlinks } from './pathSafety.js';
import { atomicWriteFile } from './transfer.js';

export const LAUNCHER_TOKEN_ID = 'novex';
export const LAUNCHER_TOKEN_PROPERTY = 'novex.launcher.token';
export const LAUNCHER_TOKEN_ENV = 'NOVEX_LAUNCHER_TOKEN';
export const LAUNCHER_TOKEN_FILE = 'novex-launcher.json';
export const PRIVATE_KEY_FILE = 'launcher-signing-key.pem';
export const ENCRYPTED_PRIVATE_KEY_FILE = 'launcher-signing-key.encrypted';
export const PUBLIC_KEY_FILE = 'launcher-public-key.txt';

function ed25519Private(key) {
    const object = key instanceof crypto.KeyObject ? key : crypto.createPrivateKey(key);
    if (object.type !== 'private' || object.asymmetricKeyType !== 'ed25519') throw new Error('Launcher signing key must be an Ed25519 private key.');
    return object;
}

/** Raw 32-byte Ed25519 public key, standard base64 (the form embedded in mods). */
export function rawPublicKeyBase64(key) {
    const object = key instanceof crypto.KeyObject && key.type === 'public' ? key : crypto.createPublicKey(key);
    if (object.asymmetricKeyType !== 'ed25519') throw new Error('Expected an Ed25519 key.');
    const raw = Buffer.from(object.export({ format: 'jwk' }).x, 'base64url');
    if (raw.length !== 32) throw new Error('Unexpected Ed25519 public key length.');
    return raw.toString('base64');
}

export function generateLauncherKeyPair() {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
    return { privateKey, publicKeyBase64: rawPublicKeyBase64(publicKey) };
}

export function createLauncherToken(privateKey, { now = Date.now(), nonce = crypto.randomBytes(16) } = {}) {
    const issuedAt = Math.trunc(Number(now));
    if (!Number.isSafeInteger(issuedAt) || issuedAt < 0) throw new Error('Invalid token issue time.');
    if (!Buffer.isBuffer(nonce) || nonce.length !== 16) throw new Error('Token nonce must be 16 bytes.');
    // Compact JSON, fields in this exact order: id, issuedAt, nonce.
    const payloadBytes = Buffer.from(JSON.stringify({ id: LAUNCHER_TOKEN_ID, issuedAt, nonce: nonce.toString('base64') }), 'utf8');
    const signature = crypto.sign(null, payloadBytes, ed25519Private(privateKey));
    const envelope = JSON.stringify({ payload: payloadBytes.toString('base64'), signature: signature.toString('base64') });
    return Buffer.from(envelope, 'utf8').toString('base64');
}

export async function writeLauncherTokenFile(gameDirectory, token) {
    const root = assertNoSymlinks(gameDirectory);
    await atomicWriteFile(path.join(root, LAUNCHER_TOKEN_FILE), JSON.stringify({ token }));
}

export async function removeLauncherTokenFile(gameDirectory) {
    await fs.rm(path.join(assertNoSymlinks(gameDirectory), LAUNCHER_TOKEN_FILE), { force: true });
}

async function readOptional(file, encoding) {
    try { return await fs.readFile(file, encoding); }
    catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

/**
 * Loads the launcher's Ed25519 signing key from `directory`, creating it on first use.
 * With `secure` storage (Electron safeStorage) the PEM is stored encrypted; otherwise it is
 * stored as an owner-only (0600) file. The private key is never returned in serialized form.
 */
export async function loadOrCreateLauncherKey(directory, secure = null) {
    const encryptedFile = path.join(directory, ENCRYPTED_PRIVATE_KEY_FILE);
    const plainFile = path.join(directory, PRIVATE_KEY_FILE);
    const publicFile = path.join(directory, PUBLIC_KEY_FILE);
    let created = false;
    let pem;

    const encrypted = await readOptional(encryptedFile);
    if (encrypted) {
        if (!secure) throw new Error('The launcher signing key is locked. Unlock your desktop keyring and restart Novex.');
        pem = await secure.decrypt(encrypted);
    } else {
        pem = await readOptional(plainFile, 'utf8');
    }

    let privateKey;
    if (pem) {
        privateKey = ed25519Private(pem);
    } else {
        privateKey = generateLauncherKeyPair().privateKey;
        const exported = privateKey.export({ type: 'pkcs8', format: 'pem' });
        await fs.mkdir(directory, { recursive: true });
        if (secure) await atomicWriteFile(encryptedFile, await secure.encrypt(exported), { mode: 0o600 });
        else await atomicWriteFile(plainFile, exported, { mode: 0o600 });
        created = true;
    }

    const publicKeyBase64 = rawPublicKeyBase64(privateKey);
    if ((await readOptional(publicFile, 'utf8'))?.trim() !== publicKeyBase64) await atomicWriteFile(publicFile, publicKeyBase64 + '\n');
    return { privateKey, publicKeyBase64, created };
}
