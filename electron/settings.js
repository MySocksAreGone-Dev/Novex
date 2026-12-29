import { app, dialog } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { assertNoSymlinks } from './pathSafety.js';
import { atomicWriteFile } from './transfer.js';

const DISCORD_APPLICATION_ID = '1558921991191400478';
let settings;
const file = () => path.join(app.getPath('userData'), 'launcher-settings.json');
export async function getSettings() {
    if (!settings) {
        try { settings = JSON.parse(await fs.readFile(file(), 'utf8')); }
        catch (error) { if (error.code !== 'ENOENT') throw new Error('Launcher settings are unreadable. Restore launcher-settings.json from backup.'); settings = {}; }
    }
    return { trackPlaytime:settings.trackPlaytime!==false, discordEnabled:settings.discordEnabled!==false, discordApplicationId:DISCORD_APPLICATION_ID, automaticUpdates:settings.automaticUpdates!==false, includePrereleases:settings.includePrereleases===true, automaticJava: settings.automaticJava !== false, launchBehavior: ['keep','minimize','hide'].includes(settings.launchBehavior) ? settings.launchBehavior : 'keep', backgroundMode: settings.backgroundMode === 'exit' ? 'exit' : 'background', backgroundNotification: settings.backgroundNotification !== false, javaPath: settings.javaPath || '', instancesDirectory: settings.instancesDirectory || path.join(app.getPath('userData'), 'instances'), dataDirectory: app.getPath('userData'), browserCacheDirectory: path.join(app.getPath('sessionData'), 'Cache'), platform: process.platform };
}
async function save(patch) {
    await getSettings();
    const next = { ...settings, ...patch };
    await fs.mkdir(app.getPath('userData'), { recursive: true });
    await atomicWriteFile(file(), JSON.stringify(next, null, 2), { mode: 0o600 });
    settings = next;
    return getSettings();
}
export async function chooseJava() {
    const result = await dialog.showOpenDialog({ title: 'Select Java executable', properties: ['openFile'], ...(process.platform === 'win32' ? { filters: [{ name: 'Java executable', extensions: ['exe'] }] } : {}) });
    if (result.canceled) return getSettings();
    const chosen = result.filePaths[0];
    if (!/^(java|javaw\.exe|java\.exe)$/.test(path.basename(chosen))) throw new Error('Select java, java.exe, or javaw.exe.');
    return save({ javaPath: chosen });
}
export const resetJava = () => save({ javaPath: '' });
export async function chooseInstanceStorage() {
    const result = await dialog.showOpenDialog({ title: 'Choose instance storage (existing files are not moved)', properties: ['openDirectory', 'createDirectory'] });
    if (result.canceled) return getSettings();
    const directory = assertNoSymlinks(result.filePaths[0]);
    await fs.access(directory, fs.constants.W_OK);
    return save({ instancesDirectory: directory });
}

export async function setBackgroundSettings(input) {
    if (!input || !['background', 'exit'].includes(input.backgroundMode) || typeof input.backgroundNotification !== 'boolean') throw new Error('Invalid background settings.');
    return save({ backgroundMode: input.backgroundMode, backgroundNotification: input.backgroundNotification });
}

export const setDetectedJava = javaPath => save({ javaPath });

export async function setLaunchSettings(input) {
    if (!input || typeof input.automaticJava !== 'boolean' || !['keep','minimize','hide'].includes(input.launchBehavior)) throw new Error('Invalid launcher preferences.');
    return save({automaticJava:input.automaticJava,launchBehavior:input.launchBehavior});
}

export async function setUpdateSettings(input){if(!input||typeof input.automatic!=='boolean'||typeof input.prereleases!=='boolean')throw new Error('Invalid update preferences.');return save({automaticUpdates:input.automatic,includePrereleases:input.prereleases});}

export async function setPrivacyPreferences(input){
 if(!input||typeof input.trackPlaytime!=='boolean'||typeof input.discordEnabled!=='boolean'||typeof input.discordApplicationId!=='string'||(input.discordApplicationId&&!/^[0-9]{17,20}$/.test(input.discordApplicationId)))throw Error('Invalid privacy preferences.');
 await getSettings();
 return save({trackPlaytime:input.trackPlaytime,playtimeDisabledAt:input.trackPlaytime?null:(settings.trackPlaytime===false?settings.playtimeDisabledAt||Date.now():Date.now()),discordEnabled:input.discordEnabled,discordApplicationId:DISCORD_APPLICATION_ID});
}
