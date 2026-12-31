import { Writable } from 'node:stream';

/**
 * Makes process.stdout and process.stderr safe to use when the launching program supplied handles
 * that Node cannot open. Node opens them lazily and throws from the getter ("open EBADF"), so any
 * dependency that merely touches process.stderr would stop Novex from starting. This happens when
 * novex.exe is opened from a Linux desktop through Wine, where both are sockets.
 * Streams that work are left alone; unusable ones discard output, as Node does without a console.
 */
export function repairStdio(target = process) {
    const repaired = [];
    for (const name of ['stdout', 'stderr']) {
        try {
            void target[name];
        } catch {
            const sink = new Writable({ write(_chunk, _encoding, done) { done(); } });
            Object.defineProperty(target, name, { configurable: true, enumerable: true, get: () => sink });
            repaired.push(name);
        }
    }
    return repaired;
}
