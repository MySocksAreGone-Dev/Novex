import {configureDiscord,setDiscordInstance,stopDiscord} from './discordPresence.js';
import { registerAppearance } from './appearanceIpc.js';
import { toggleContent } from './contentConfig.js';
import { registerContent, contentBusy } from './contentIpc.js';
import { initializeUpdates, updateStatus, laterUpdate, updatePreferences, installUpdate } from './updates.js';
import { transferContext } from './transfer.js';
import { registerLauncherFeatures } from './launcherFeatures.js';
import { activityBusy, trackedActivity } from './activity.js';
import { identifyInstalledMods } from './modIdentity.js';
import launchDiagnostics from './launchDiagnostics.cjs';
import { listInstalledMods } from './fileManager.js';
import { runUtility, utilitiesBusy } from './utilities.js';
import { checkUpdates, openUpdate, downloadUpdate, openUpdateFolder } from './updates.js';
import { pathToFileURL } from 'node:url';
import { getSettings, setPrivacyPreferences, chooseJava, resetJava, chooseInstanceStorage, setBackgroundSettings } from './settings.js';
import { safeSegment } from './pathSafety.js';
import { diagnostic, minecraftDiagnostic } from './diagnostics.js';
import { createPlaytimeContext } from './playtime.js';
import { removeSecure } from './secureStore.js';
import { AUTH_SCHEME } from './authProtocol.js';
import { loginMicrosoft, cancelMicrosoftLogin, handleMicrosoftCallback, getMinecraftAccounts, selectMinecraftAccount, removeMinecraftAccount, refreshMinecraftAccount, addLocalAccount, getLaunchIdentity } from './minecraftAccounts.js';
import { initializeLifecycle, attachMainWindow, updateLifecycle, openNovex } from './lifecycle.js';
import {
    app,
    BrowserWindow,
    ipcMain,
    shell
} from "electron";

import {
    launchMinecraft,
    stopMinecraft,
    isMinecraftRunning,
    getMinecraftState
} from "./minecraftLauncher.js";

import path from "path";
import { fileURLToPath } from "url";

import {
    createInstanceDirectory,
    deleteInstanceDirectory,
    getInstanceDirectory,
    validateInstanceDirectory
} from "./instanceManager.js";
import { issueLauncherToken } from "./launcherKeys.js";
import { writeLauncherTokenFile, removeLauncherTokenFile } from "./launcherToken.js";

import {
    installMinecraft,
    cancelMinecraftInstall
} from "./minecraftInstaller.js";

import {
    listFiles,
    createFolder,
    deletePath,
    renamePath,
    readText,
    writeText
} from "./fileManager.js";

import {
    installMod,
    installFavorites,
    installModpack,
    installResourcePack
} from "./modrinthManager.js";


const __filename =
    fileURLToPath(import.meta.url);

const __dirname =
    path.dirname(__filename);




let consoleWindow = null;
let mainWindow = null;
let activeLaunch = null;
let launchPending = false;
let recentGameLog = '';
let lastLaunchMessage = '';
const trustedContents = new WeakSet();
const originalHandle = ipcMain.handle.bind(ipcMain);
let activeMutations = 0;
let togglingMod = false;
function handle(channel, listener) {
    originalHandle(channel, async (event, ...args) => {
        const expected = app.isPackaged ? pathToFileURL(path.join(__dirname, '../dist/index.html')).href : 'http://localhost:5173/';
        if (!trustedContents.has(event.sender) || event.senderFrame !== event.sender.mainFrame || event.senderFrame.url.split(String.fromCharCode(35))[0] !== expected) throw new Error('Untrusted IPC sender.');
        const mutation = /^(instances:(create|delete)|minecraft:(launch|install)|fabric:|mods:(install|setEnabled)|modpacks:install|resourcepacks:install|settings:(java|storage)|files:(delete|write|rename|create))/.test(channel);
        if (mutation && channel !== 'instances:create' && activityBusy()) throw new Error('Wait for active background tasks before modifying instance files.');
        if (mutation && contentBusy())throw new Error('Wait for the content operation to finish.');
        if (mutation && togglingMod) throw new Error('Wait for the mod toggle to finish.');
        if (mutation && utilitiesBusy()) throw new Error('Wait for the current instance utility operation to finish.');
        if(mutation) activeMutations++;
        try {
            if (args.some(arg => typeof arg === 'string' && arg.length > 2 * 1024 * 1024)) throw new Error('Input is too large.');
            if (/^(minecraft:install|mods:install|modpacks:install|resourcepacks:install)$/.test(channel)) {
                return await trackedActivity({label:channel==='minecraft:install'?'Minecraft installation':`${args[0]?.name || 'Instance'} · ${channel.split(':')[0]}`,kind:'download',cancellable:true},()=>listener(event,...args));
            }
            return await listener(event, ...args);
        } catch (error) {
            void diagnostic({ stage: channel, serviceCode: error.code || 'operation_failed' });
            const friendly = error.code === 'EACCES' || error.code === 'EPERM' ? 'Permission denied. Choose a writable location and check file permissions.' : error.name === 'AbortError' ? 'Operation cancelled.' : error.message === 'fetch failed' ? 'Network unavailable. Check your connection and try again.' : String(error.message || 'Operation failed.').split('\n')[0].slice(0, 400);
            throw new Error(friendly);
        } finally { if(mutation) activeMutations--; }
    });
}
function broadcast(channel, data) {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, data);
}
function gameLog(message) { recentGameLog = (recentGameLog + String(message) + '\n').slice(-256 * 1024); lastLaunchMessage = String(message).slice(-1000); void minecraftDiagnostic(message); broadcast('minecraft:log', message); sendConsoleLog(message); }
function gameState(state) {
    if(state === 'starting') { recentGameLog = ''; lastLaunchMessage = ''; }
    broadcast('minecraft:state', state);
    if(state==='running')setDiscordInstance(activeLaunch?.name||'Minecraft');
    if(['stopped','crashed'].includes(state))setDiscordInstance('');
    if (['stopped', 'crashed'].includes(state)) activeLaunch = null;
    updateLifecycle();
}
function launchOptions(options) {
    if (!options || typeof options !== 'object') throw new Error('Invalid Minecraft options.');
    safeSegment(options.version, 'Minecraft version');
    if (!['vanilla', 'fabric', 'quilt', 'forge', 'neoforge'].includes(options.loader)) throw new Error('Invalid loader.');
    if (options.loaderVersion) safeSegment(options.loaderVersion, 'loader version');
    return { instanceDirectory: validateInstanceDirectory(options.instanceDirectory), version: options.version, loader: options.loader, loaderVersion: options.loaderVersion };
}

registerLauncherFeatures(handle, broadcast, () => launchPending || isMinecraftRunning() || activeMutations > 0 || utilitiesBusy() || contentBusy());
registerContent(handle,()=>launchPending||isMinecraftRunning()||activeMutations>0||utilitiesBusy());

handle('content:installed', async (_event,instance) => {const root=await getInstanceDirectory(instance);const entries=(await Promise.all(['mods','resourcepacks','shaderpacks'].map(folder=>identifyInstalledMods(root,folder)))).flat();return entries.map(entry=>({projectId:entry.version.project_id,versionId:entry.version.id,name:entry.version.name}));});
handle('mods:installedProjects', async (_event, instance) => [...new Set((await identifyInstalledMods(await getInstanceDirectory(instance))).map(entry=>entry.version.project_id))]);
handle('mods:list', async (_event, instance) => listInstalledMods(await getInstanceDirectory(instance)));
handle('mods:setEnabled', async (_event, instance, name, enabled) => {
    if(launchPending || isMinecraftRunning() || activeMutations > 1) throw new Error('Stop Minecraft and wait for installations before changing mods.');
    togglingMod = true;
    try { return await toggleContent(await getInstanceDirectory(instance),'mod', name, enabled); }
    finally { togglingMod = false; }
});
handle('utilities:run', (_event, action, instance, input) => {
    if((activityBusy() || activeMutations || contentBusy()) && !['servers-list','storage','java','storage-open'].includes(action)) throw new Error('Wait for the current installation or file operation to finish.');
    const run=activityProgress=>runUtility(action, instance, input, { progress: message => {broadcast('utilities:progress',message);activityProgress?.(typeof message==='string'?{message}:message);}, running: () => launchPending || isMinecraftRunning() });
    if(['update','project-update'].includes(action))return trackedActivity({label:`${instance?.name || 'Instance'} · mod update`,instanceId:instance?.id,kind:'content',cancellable:true},run);
    if(['clone','backup'].includes(action))return trackedActivity({label:action==='clone'?`Clone ${instance?.name||'instance'}`:`Backup ${input?.name||'world'}`,instanceId:instance?.id,kind:'file-copy',cancellable:true},run);
    return run();
});
handle('external:open', (_event, value) => {
    if (typeof value !== 'string' || value.length > 2048 || /[\u0000-\u0020\u007f]/.test(value)) throw new Error('Invalid link.');
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Only HTTPS links are allowed.');
    return shell.openExternal(url.href);
});
handle('updates:check', () => checkUpdates(true));
handle('updates:status',()=>updateStatus());
handle('updates:later',()=>laterUpdate());
handle('updates:preferences',(_event,input)=>updatePreferences(input));
handle('updates:install',()=>installUpdate(()=>launchPending||isMinecraftRunning()||activeMutations>0||utilitiesBusy()||contentBusy()));
handle('updates:open', () => openUpdate());
handle('updates:download', (_event, format) => downloadUpdate(format));
handle('updates:folder', () => openUpdateFolder());
handle('settings:get', () => getSettings());
handle('settings:privacy', async (_event,input) => {const preferences=await setPrivacyPreferences(input);void configureDiscord(preferences);return preferences;});
handle('settings:java', () => chooseJava());
handle('settings:java-reset', () => resetJava());
handle('settings:storage', () => chooseInstanceStorage());
handle('settings:background', (_event, input) => setBackgroundSettings(input));
const appearance = registerAppearance(handle);
handle('minecraft-accounts:list', () => getMinecraftAccounts());
handle('minecraft-accounts:login', () => { appearance.cancel(); return loginMicrosoft(message => broadcast('minecraft-accounts:progress', message)); });
handle('minecraft-accounts:cancel', () => cancelMicrosoftLogin());
for (const [channel, action] of [['select', selectMinecraftAccount], ['remove', removeMinecraftAccount], ['refresh', refreshMinecraftAccount]]) {
    handle('minecraft-accounts:' + channel, (_event, id) => { if (typeof id !== 'string' || !/^(local-)?[a-f0-9]{32}$/i.test(id)) throw new Error('Invalid Minecraft account ID.'); if(channel==='select'||channel==='remove')appearance.cancel(); return action(id); });
}
handle('minecraft-accounts:local', (_event, name) => { appearance.cancel(); return addLocalAccount(name); });
handle('minecraft:status', () => ({ state: getMinecraftState(), lastError: lastLaunchMessage, ...activeLaunch }));
const primaryInstance = app.requestSingleInstanceLock();
if (!primaryInstance) app.quit();
app.on('second-instance', (_event, argv) => {
    for (const value of argv) if (value.startsWith(AUTH_SCHEME + '://')) handleMicrosoftCallback(value);
    openNovex();
});
app.on('open-url', (event, url) => { event.preventDefault(); handleMicrosoftCallback(url); });
initializeLifecycle({ createWindow, icon: path.join(__dirname, '../public/novex.png'), log: gameLog, state: gameState });





function escapeHtml(value) {

    return String(value ?? "").replace(
        /[&<>"']/g,
        character => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&apos;"
        }[character])
    );

}




function createConsoleWindow(
    instanceName = "Minecraft"
) {

    if (
        consoleWindow &&
        !consoleWindow.isDestroyed()
    ) {

        consoleWindow.focus();

        consoleWindow.webContents
            .executeJavaScript(
                `window.novexConsole?.setInstance(${JSON.stringify(
                    String(instanceName)
                )})`
            )
            .catch(() => {});

        return consoleWindow;

    }


    consoleWindow =
        new BrowserWindow({

            width: 980,

            height: 620,

            minWidth: 700,

            minHeight: 420,

            title:
                `Minecraft Console — ${instanceName}`,

            backgroundColor:
                "rgb(9, 10, 11)",

            autoHideMenuBar:
                true,

            webPreferences: {

                contextIsolation:
                    true,

                nodeIntegration:
                    false,

                sandbox:
                    true

            }

        });


    const html =
        `<!doctype html>

<html>

<head>

<meta charset="UTF-8">

<title>
Minecraft Console
</title>

<style>

* {
    box-sizing: border-box;
}

html,
body {

    width: 100%;

    height: 100%;

    margin: 0;

    background: rgb(9, 10, 11);

    color: rgb(231, 232, 234);

    font-family:
        Inter,
        -apple-system,
        BlinkMacSystemFont,
        "Segoe UI",
        sans-serif;

    overflow: hidden;

}

body {

    display: flex;

    flex-direction: column;

}

.header {

    height: 68px;

    display: flex;

    align-items: center;

    justify-content: space-between;

    padding: 0 18px;

    border-bottom:
        1px solid rgb(36, 39, 43);

    background:
        rgb(16, 18, 20);

}

.eyebrow {

    font-size: 9px;

    font-weight: 800;

    letter-spacing: .16em;

    color: rgb(102, 107, 114);

    text-transform: uppercase;

}

.title {

    margin-top: 3px;

    font-size: 14px;

    font-weight: 750;

}

.actions {

    display: flex;

    gap: 7px;

}

.actions button {

    border:
        1px solid rgb(48, 52, 58);

    background:
        rgb(24, 26, 29);

    color:
        rgb(207, 209, 212);

    border-radius:
        8px;

    padding:
        8px 11px;

    cursor:
        pointer;

}

.actions button:hover {

    background:
        rgb(32, 35, 40);

}

.output {

    flex: 1;

    overflow:
        auto;

    padding:
        14px 16px;

    font:
        12px/1.55
        Consolas,
        "Cascadia Mono",
        "Courier New",
        monospace;

    white-space:
        pre-wrap;

    word-break:
        break-word;

    background:
        rgb(7, 8, 9);

}

.line {

    display:
        block;

}

.normal {

    color:
        rgb(197, 200, 204);

}

.warn {

    color:
        rgb(208, 189, 124);

}

.error {

    color:
        rgb(223, 143, 143);

}

.empty {

    color:
        rgb(85, 90, 96);

}

.footer {

    height:
        45px;

    display:
        flex;

    align-items:
        center;

    gap:
        12px;

    padding:
        0 16px;

    border-top:
        1px solid rgb(36, 39, 43);

    background:
        rgb(16, 18, 20);

    color:
        rgb(101, 106, 112);

    font-size:
        10px;

}

.footer label {

    display:
        flex;

    gap:
        6px;

    align-items:
        center;

}

.count {

    margin-left:
        auto;

}

.output::-webkit-scrollbar {

    width:
        8px;

}

.output::-webkit-scrollbar-thumb {

    background:
        rgb(48, 52, 58);

    border-radius:
        99px;

}

</style>

</head>

<body>

<header class="header">

<div>

<div class="eyebrow">

NOVEX CLIENT

</div>

<div
    class="title"
    id="instance"
>

${escapeHtml(instanceName)}

</div>

</div>

<div class="actions">

<button id="clear">

Clear

</button>

<button id="copy">

Copy

</button>

</div>

</header>

<main
    id="output"
    class="output"
>

<span
    id="empty"
    class="empty"
>

Waiting for Minecraft output...

</span>

</main>

<footer class="footer">

<label>

<input
    id="auto"
    type="checkbox"
    checked
>

Auto-scroll

</label>

<span
    id="count"
    class="count"
>

0 lines

</span>

</footer>

<script>

const output =
    document.getElementById("output");

const empty =
    document.getElementById("empty");

const count =
    document.getElementById("count");

const auto =
    document.getElementById("auto");

const instance =
    document.getElementById("instance");

let lines = [];


function add(message) {

    if (empty) {
        empty.remove();
    }

    const parts =
        String(message)
            .split(/(?<=\\\\n)/);

    for (
        const text of parts
    ) {

        if (!text) {
            continue;
        }

        const span =
            document.createElement(
                "span"
            );

        span.className =
            "line " +
            (
                /error|exception|fatal/i
                    .test(text)
                    ? "error"
                    : /warn/i.test(text)
                        ? "warn"
                        : "normal"
            );

        span.textContent =
            text;

        output.appendChild(
            span
        );

        lines.push(text);

    }

    count.textContent =
        lines.length +
        " lines";

    if (
        auto.checked
    ) {

        output.scrollTop =
            output.scrollHeight;

    }

}


document
    .getElementById("clear")
    .onclick = () => {

        lines = [];

        output.innerHTML =
            "";

        count.textContent =
            "0 lines";

    };


document
    .getElementById("copy")
    .onclick = async () => {

        try {

            await navigator.clipboard.writeText(
                lines.join("")
            );

        } catch {}

    };


window.novexConsole = {

    add,

    setInstance:
        name => {

            instance.textContent =
                name;

            document.title =
                "Minecraft Console — " +
                name;

        }

};

</script>

</body>

</html>`;


    consoleWindow.webContents.once('did-finish-load', () => { if(recentGameLog) sendConsoleLog(recentGameLog); });
    consoleWindow.loadURL(
        `data:text/html;charset=UTF-8,${encodeURIComponent(
            html
        )}`
    );


    consoleWindow.on(
        "closed",
        () => {

            consoleWindow =
                null;

            const main =
                BrowserWindow
                    .getAllWindows()
                    .find(
                        window =>
                            !window.isDestroyed()
                    );

            if (
                main &&
                !main.isDestroyed()
            ) {

                main.webContents.send(
                    "minecraft:console-closed"
                );

            }

        }
    );


    return consoleWindow;

}




function sendConsoleLog(
    message
) {

    if (
        consoleWindow &&
        !consoleWindow.isDestroyed()
    ) {

        consoleWindow.webContents
            .executeJavaScript(
                `window.novexConsole?.add(${JSON.stringify(
                    String(message)
                )})`
            )
            .catch(() => {});

    }

}




function createWindow() {

    const win =
        new BrowserWindow({

            width: 1200,

            height: 750,

            icon:
                path.join(
                    __dirname,
                    process.platform === "win32" ? "../public/novex.ico" : "../public/novex.png"
                ),

            webPreferences: {

                preload:
                    path.join(
                        __dirname,
                        "preload.cjs"
                    ),

                contextIsolation:
                    true,

                nodeIntegration:
                    false,



                sandbox:
                    true

            }

        });




    mainWindow = win;
    trustedContents.add(win.webContents);
    attachMainWindow(win);
    win.webContents.on('will-navigate', event => event.preventDefault());
    win.webContents.setWindowOpenHandler(({ url }) => {
        try { if (new URL(url).protocol === 'https:') void shell.openExternal(url).catch(() => {}); } catch {}
        return { action: 'deny' };
    });
    win.webContents.session.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
    win.webContents.session.setPermissionCheckHandler(() => false);
    win.removeMenu();


    if (app.isPackaged) {

        win.loadFile(

            path.join(
                __dirname,
                "../dist/index.html"
            )

        );

    } else {

        win.loadURL(
            "http://localhost:5173"
        );



    }

}




handle(

    "instances:create",

    async (
        _event,
        instance
    ) => {

        if(activityBusy(await getInstanceDirectory(instance)))throw new Error('This instance is currently installing.');
        return await createInstanceDirectory(
            instance
        );

    }

);




handle(

    "instances:delete",

    async (
        _event,
        instance
    ) => {

        if (activeLaunch?.instanceDirectory === await getInstanceDirectory(instance)) throw new Error('Stop Minecraft before deleting its instance.');
        await deleteInstanceDirectory(instance);

        return true;

    }

);




handle(

    "instances:getDirectory",

    async (
        _event,
        instance
    ) => {

        return getInstanceDirectory(
            instance
        );

    }

);




handle(

    "instances:openFolder",

    async (
        _event,
        instance
    ) => {

        const directory =
            await getInstanceDirectory(
                instance
            );


        const error =
            await shell.openPath(
                directory
            );


        if (error) {

            throw new Error(
                error
            );

        }


        return true;

    }

);




handle(

    "minecraft:console-open",

    async (
        _event,
        instanceName
    ) => {

        createConsoleWindow(
            instanceName ||
            "Minecraft"
        );

        return true;

    }

);




handle(

    "minecraft:console-close",

    () => {

        if (
            consoleWindow &&
            !consoleWindow.isDestroyed()
        ) {

            consoleWindow.close();

        }

        return true;

    }

);




handle(

    "minecraft:install",

    async (
        event,
        options
    ) => {

        const window =
            BrowserWindow.fromWebContents(
                event.sender
            );


        return await installMinecraft({

            ...launchOptions(options),

            onProgress:
                progress => {
                    transferContext.getStore()?.progress?.(progress);
                    sendInstallProgress(
                        window,
                        progress
                    );

                }

        });

    }

);




function sendInstallProgress(

    window,

    progress

) {

    if (

        window &&
        !window.isDestroyed()

    ) {

        window.webContents.send(

            "minecraft:install-progress",

            progress

        );

    }

}




// Signs a fresh activation token and writes novex-launcher.json. A token failure never blocks
// playing: the game still starts, and mods that require activation simply will not activate.
async function prepareLauncherToken(instanceDirectory) {
    try {
        const token = await issueLauncherToken({ onCreated: publicKey => gameLog(`[Novex] Created launcher signing key. Public key for mods: ${publicKey}`) });
        await writeLauncherTokenFile(instanceDirectory, token);
        return token;
    } catch (error) {
        await removeLauncherTokenFile(instanceDirectory).catch(() => {});
        gameLog('[Novex] Launcher activation token unavailable for this launch.');
        await minecraftDiagnostic(JSON.stringify({ stage: 'launcher-token', error: launchDiagnostics.describeError(error) }));
        return null;
    }
}

handle('minecraft:launch', async (_event, options) => {
    if (launchPending || isMinecraftRunning()) throw new Error('Minecraft is already starting or running.');
    if (activityBusy()) throw new Error('Wait for active installations to finish before launching Minecraft.');
    launchPending = true;
    let identity;
    let phase = 'validate-instance';
    try {
        const validated = launchOptions(options);
        phase = 'resolve-launch-identity';
        identity = await getLaunchIdentity();
        phase = 'prepare-and-spawn';
        activeLaunch = { name:String(options.name||options.instanceName||path.basename(validated.instanceDirectory).replace(/-[a-f0-9]{8}-[a-f0-9-]{27}$/i,'')).slice(0,90), instanceDirectory: validated.instanceDirectory, instanceId: typeof options.instanceId === 'string' ? options.instanceId : null, accountId: identity.accountId };
        const playtime=await createPlaytimeContext(activeLaunch.instanceId,identity.accountId,validated.version);
        const result = await launchMinecraft({ ...validated, ...identity, prepareLauncherToken: () => prepareLauncherToken(validated.instanceDirectory), playtime, onLog: gameLog, onState: gameState });
        const behavior=(await getSettings()).launchBehavior;
        if(behavior==='minimize')mainWindow?.minimize();
        if(behavior==='hide')mainWindow?.hide();
        return result;
    } catch (error) {
        activeLaunch = null;

        const safeError = launchDiagnostics.describeError(error,[identity?.accessToken]);
        await minecraftDiagnostic(JSON.stringify({stage:'minecraft:launch',phase,error:safeError}));

        const safe = new Error(safeError.message || 'Minecraft could not start. See Novex logs.');
        safe.code = error.code;
        throw safe;
    }
    finally { launchPending = false; updateLifecycle(); }
});




handle('minecraft:stop', () => stopMinecraft(gameLog, gameState));



handle(

    "minecraft:cancel-install",

    () => {

        return cancelMinecraftInstall();

    }

);




handle(

    "minecraft:is-running",

    () => {

        return isMinecraftRunning();

    }

);




handle(

    "files:list",

    async (
        _event,
        instance,
        relativePath = ""
    ) => {

        const root =
            await getInstanceDirectory(
                instance
            );


        return listFiles(
            root,
            relativePath
        );

    }

);


handle(

    "files:createFolder",

    async (
        _event,
        instance,
        relativePath
    ) => {

        const root =
            await getInstanceDirectory(
                instance
            );


        await createFolder(
            root,
            relativePath
        );


        return true;

    }

);


handle(

    "files:delete",

    async (
        _event,
        instance,
        relativePath
    ) => {

        const root =
            await getInstanceDirectory(
                instance
            );


        await deletePath(
            root,
            relativePath
        );


        return true;

    }

);


handle(

    "files:rename",

    async (
        _event,
        instance,
        relativePath,
        newName
    ) => {

        const root =
            await getInstanceDirectory(
                instance
            );


        await renamePath(
            root,
            relativePath,
            newName
        );


        return true;

    }

);


handle(

    "files:readText",

    async (
        _event,
        instance,
        relativePath
    ) => {

        const root =
            await getInstanceDirectory(
                instance
            );


        return readText(
            root,
            relativePath
        );

    }

);


handle(

    "files:writeText",

    async (
        _event,
        instance,
        relativePath,
        content
    ) => {

        const root =
            await getInstanceDirectory(
                instance
            );


        await writeText(
            root,
            relativePath,
            content
        );


        return true;

    }

);




handle(

    "mods:install",

    async (
        _event,
        instance,
        projectId,
        versionId
    ) => {

        const root =
            await getInstanceDirectory(
                instance
            );


        return installMod({

            instanceDirectory:
                root,

            projectId,

            versionId,

            gameVersion:
                instance.minecraftVersion,

            loader:
                instance.loader

        });

    }

);




handle(

    "mods:installFavorites",

    async (
        _event,
        instance,
        projectIds
    ) => {

        const root =
            await getInstanceDirectory(
                instance
            );


        return installFavorites({

            instanceDirectory:
                root,

            gameVersion:
                instance.minecraftVersion,

            loader:
                instance.loader,

            projectIds

        });

    }

);




handle(

    "modpacks:install",

    async (
        _event,
        instance,
        projectId,
        versionId
    ) => {

        const root =
            await getInstanceDirectory(
                instance
            );


        return installModpack({

            instanceDirectory:
                root,

            projectId,

            versionId,
            gameVersion: instance.minecraftVersion,
            loader: instance.loader

        });

    }

);




handle(

    "resourcepacks:install",

    async (
        _event,
        instance,
        projectId,
        versionId,
        kind="resourcepack"
    ) => {

        if(!['resourcepack','shader'].includes(kind))throw new Error('Invalid pack type.');
        const root =
            await getInstanceDirectory(
                instance
            );


        return installResourcePack({

            instanceDirectory:
                root,

            projectId, kind,

            versionId,

            gameVersion:
                instance.minecraftVersion

        });

    }

);




app.on('will-quit',stopDiscord);
app.whenReady().then(() => {
    void removeSecure('supabase-session').catch(() => {});
    void getSettings().then(configureDiscord).catch(()=>{});
    if (!primaryInstance) return;
    initializeUpdates(broadcast);


    createWindow();


    app.on(

        "activate",

        () => {

            if (

                BrowserWindow
                    .getAllWindows()
                    .length === 0

            ) {

                createWindow();

            }

        }

    );

});
