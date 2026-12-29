import { app } from 'electron';
import path from 'node:path';
import crypto from 'node:crypto';
import { getSettings } from './settings.js';

const directory = () => path.join(app.getPath('userData'), 'playtime');

export async function createPlaytimeContext(instanceId, minecraftAccountId, minecraftVersion) {
    if (!(await getSettings()).trackPlaytime) return null;
    return {
        settingsFile: path.join(app.getPath('userData'), 'launcher-settings.json'),
        id: crypto.randomUUID(),
        directory: directory(),
        instanceId: typeof instanceId === 'string' && /^[a-f0-9-]{36}$/i.test(instanceId) ? instanceId : null,
        minecraftAccountId,
        minecraftVersion
    };
}
