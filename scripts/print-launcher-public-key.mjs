// Prints the launcher's raw Ed25519 public key (base64) for embedding in mods.
// Reads only the public key file; never touches the private key. See docs/launcher-token.md.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const appData = process.platform === 'win32' ? process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming')
    : process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support')
    : process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
const file = path.join(process.argv[2] || path.join(appData, 'Novex-client'), 'launcher-public-key.txt');

try {
    const key = fs.readFileSync(file, 'utf8').trim();
    if (!/^[A-Za-z0-9+/]{43}=$/.test(key)) throw new Error(`Unexpected content in ${file}`);
    console.log(key);
} catch (error) {
    if (error.code !== 'ENOENT') throw error;
    console.error(`No launcher public key at ${file}. Launch Minecraft once from Novex Client to create the key pair,\nor pass the Novex app data folder as an argument.`);
    process.exitCode = 1;
}
