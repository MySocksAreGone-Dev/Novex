import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import {
    createLauncherToken, loadOrCreateLauncherKey, writeLauncherTokenFile, removeLauncherTokenFile,
    PUBLIC_KEY_FILE, PRIVATE_KEY_FILE, ENCRYPTED_PRIVATE_KEY_FILE, LAUNCHER_TOKEN_FILE
} from '../electron/launcherToken.js';

const STANDARD_BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const tempDir = () => fs.mkdtemp(path.join(os.tmpdir(), 'novex-token-test-'));

// Test-only decoder mirroring docs/launcher-token.md; the app itself never verifies tokens.
function decodeAndVerify(token, publicKeyBase64) {
    assert.match(token, STANDARD_BASE64);
    const outerJson = Buffer.from(token, 'base64').toString('utf8');
    const outer = JSON.parse(outerJson);
    assert.deepEqual(Object.keys(outer), ['payload', 'signature']);
    assert.match(outer.payload, STANDARD_BASE64);
    assert.match(outer.signature, STANDARD_BASE64);
    const payloadBytes = Buffer.from(outer.payload, 'base64');
    const signature = Buffer.from(outer.signature, 'base64');
    assert.equal(signature.length, 64);
    const raw = Buffer.from(publicKeyBase64, 'base64');
    assert.equal(raw.length, 32);
    const publicKey = crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: raw.toString('base64url') }, format: 'jwk' });
    return { outerJson, payloadJson: payloadBytes.toString('utf8'), valid: crypto.verify(null, payloadBytes, publicKey, signature) };
}

test('token is signed with the stored key and verifies against the stored raw public key', async () => {
    const dir = await tempDir();
    try {
        const key = await loadOrCreateLauncherKey(dir);
        assert.equal(key.created, true);
        const storedPublic = (await fs.readFile(path.join(dir, PUBLIC_KEY_FILE), 'utf8')).trim();
        assert.equal(storedPublic, key.publicKeyBase64);

        const before = Date.now();
        const token = createLauncherToken(key.privateKey);
        const { outerJson, payloadJson, valid } = decodeAndVerify(token, storedPublic);
        assert.equal(valid, true);
        assert.equal(outerJson, JSON.stringify(JSON.parse(outerJson)), 'outer JSON is compact');
        assert.equal(payloadJson, JSON.stringify(JSON.parse(payloadJson)), 'payload JSON is compact');
        const payload = JSON.parse(payloadJson);
        assert.deepEqual(Object.keys(payload), ['id', 'issuedAt', 'nonce']);
        assert.equal(payload.id, 'novex');
        assert.ok(Number.isSafeInteger(payload.issuedAt) && payload.issuedAt >= before && payload.issuedAt <= Date.now());
        assert.match(payload.nonce, STANDARD_BASE64);
        assert.equal(Buffer.from(payload.nonce, 'base64').length, 16);
        assert.notEqual(JSON.parse(Buffer.from(createLauncherToken(key.privateKey), 'base64')).payload, JSON.parse(outerJson).payload, 'nonce differs per token');
    } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('exact payload bytes match the documented format', () => {
    const { privateKey } = crypto.generateKeyPairSync('ed25519');
    const token = createLauncherToken(privateKey, { now: 1767225600000, nonce: Buffer.alloc(16, 1) });
    const outer = JSON.parse(Buffer.from(token, 'base64').toString('utf8'));
    assert.equal(Buffer.from(outer.payload, 'base64').toString('utf8'), '{"id":"novex","issuedAt":1767225600000,"nonce":"AQEBAQEBAQEBAQEBAQEBAQ=="}');
});

test('tampered payloads and other keys fail verification', async () => {
    const dir = await tempDir();
    try {
        const key = await loadOrCreateLauncherKey(dir);
        const outer = JSON.parse(Buffer.from(createLauncherToken(key.privateKey), 'base64').toString('utf8'));
        const payload = JSON.parse(Buffer.from(outer.payload, 'base64').toString('utf8'));
        const forged = { payload: Buffer.from(JSON.stringify({ ...payload, issuedAt: payload.issuedAt + 1 })).toString('base64'), signature: outer.signature };
        assert.equal(decodeAndVerify(Buffer.from(JSON.stringify(forged)).toString('base64'), key.publicKeyBase64).valid, false);
        const other = crypto.generateKeyPairSync('ed25519').privateKey;
        assert.equal(decodeAndVerify(createLauncherToken(other), key.publicKeyBase64).valid, false);
    } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('signing key persists, is owner-only, and is encrypted when secure storage exists', async () => {
    const dir = await tempDir();
    try {
        const first = await loadOrCreateLauncherKey(dir);
        const second = await loadOrCreateLauncherKey(dir);
        assert.equal(second.created, false);
        assert.equal(second.publicKeyBase64, first.publicKeyBase64);
        const pem = await fs.readFile(path.join(dir, PRIVATE_KEY_FILE), 'utf8');
        assert.match(pem, /BEGIN PRIVATE KEY/);
        if (process.platform !== 'win32') assert.equal((await fs.stat(path.join(dir, PRIVATE_KEY_FILE))).mode & 0o777, 0o600);
        assert.ok(!(await fs.readFile(path.join(dir, PUBLIC_KEY_FILE), 'utf8')).includes('PRIVATE'));

        const secureDir = await tempDir();
        try {
            const mask = buffer => Buffer.from(buffer).map(byte => byte ^ 0x5a);
            const secure = { encrypt: async text => mask(Buffer.from(text)), decrypt: async data => mask(data).toString('utf8') };
            const created = await loadOrCreateLauncherKey(secureDir, secure);
            await assert.rejects(fs.access(path.join(secureDir, PRIVATE_KEY_FILE)));
            const stored = await fs.readFile(path.join(secureDir, ENCRYPTED_PRIVATE_KEY_FILE));
            assert.ok(!stored.toString('latin1').includes('PRIVATE KEY'));
            assert.equal((await loadOrCreateLauncherKey(secureDir, secure)).publicKeyBase64, created.publicKeyBase64);
            await assert.rejects(loadOrCreateLauncherKey(secureDir, null), /locked/);
        } finally { await fs.rm(secureDir, { recursive: true, force: true }); }
    } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('token file is overwritten on every launch in the documented form', async () => {
    const dir = await tempDir();
    try {
        await fs.writeFile(path.join(dir, LAUNCHER_TOKEN_FILE), '{"id":"novex","schemaVersion":1}');
        await writeLauncherTokenFile(dir, 'first');
        await writeLauncherTokenFile(dir, 'second');
        assert.equal(await fs.readFile(path.join(dir, LAUNCHER_TOKEN_FILE), 'utf8'), '{"token":"second"}');
        await removeLauncherTokenFile(dir);
        await assert.rejects(fs.access(path.join(dir, LAUNCHER_TOKEN_FILE)));
    } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('game process receives the token environment variable and logs redact it', { timeout: 15000 }, async () => {
    const script = fileURLToPath(new URL('../electron/gameSupervisor.cjs', import.meta.url));
    const child = spawn(process.execPath, [script], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'], env: { ...process.env, NOVEX_LAUNCHER_TOKEN: 'stale' } });
    const messages = [];
    child.on('message', message => messages.push(message));
    const code = "console.log(process.env.NOVEX_LAUNCHER_TOKEN); process.exit(process.env.NOVEX_LAUNCHER_TOKEN === 'dG9rZW4tdmFsdWU=' ? 0 : 3)";
    child.send({ type: 'launch', executable: process.execPath, args: ['-e', code], cwd: os.tmpdir(), secret: 'unused', launcherToken: 'dG9rZW4tdmFsdWU=' });
    await once(child, 'exit');
    assert.ok(messages.some(m => m.type === 'closed' && m.code === 0));
    const logs = messages.filter(m => m.type === 'log').map(m => m.text).join('');
    assert.ok(!logs.includes('dG9rZW4tdmFsdWU='));
    assert.match(logs, /\[REDACTED\]/);
});
