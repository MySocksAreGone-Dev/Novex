import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { repairStdio } from '../electron/safeStdio.js';

const read = file => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const broken = () => { throw Object.assign(new Error('open EBADF'), { code: 'EBADF' }); };

test('unusable stdout and stderr are replaced with streams that discard output', async () => {
    const target = {};
    for (const name of ['stdout', 'stderr']) Object.defineProperty(target, name, { configurable: true, enumerable: true, get: broken });
    assert.throws(() => target.stderr, /EBADF/);
    assert.deepEqual(repairStdio(target), ['stdout', 'stderr']);
    for (const name of ['stdout', 'stderr']) {
        assert.equal(target[name], target[name], 'the getter returns one stable stream');
        await new Promise((resolve, reject) => target[name].write('ignored', error => error ? reject(error) : resolve()));
    }
    const logger = new console.Console(target.stdout, target.stderr);
    assert.doesNotThrow(() => { logger.log('out'); logger.error('err'); });
});

test('working streams are left untouched', () => {
    const stdout = {};
    const target = { stdout };
    Object.defineProperty(target, 'stderr', { configurable: true, enumerable: true, get: broken });
    assert.deepEqual(repairStdio(target), ['stderr']);
    assert.equal(target.stdout, stdout);
});

test('the app starts through the bootstrap, which repairs stdio before loading anything else', () => {
    assert.equal(JSON.parse(read('package.json')).main, 'electron/bootstrap.js');
    const bootstrap = read('electron/bootstrap.js').replace(/^\s*\/\/.*$/gm, '');
    // A static import of main.js (or of any package) would load before repairStdio() runs.
    assert.deepEqual([...bootstrap.matchAll(/^import .*$/gm)].map(match => match[0]), ["import { repairStdio } from './safeStdio.js';"]);
    assert.ok(bootstrap.indexOf('repairStdio();') < bootstrap.indexOf("await import('./main.js')"));
    assert.ok(bootstrap.includes("await import('./main.js')"));
    assert.deepEqual([...read('electron/safeStdio.js').matchAll(/^import .*$/gm)].map(match => match[0]), ["import { Writable } from 'node:stream';"]);
});
