

const { spawn } = require('node:child_process');
const {redact,describeError} = require('./launchDiagnostics.cjs');
const {monitor}=require('./processMetrics.cjs');
const {recordPlaytime}=require('./playtimeRecorder.cjs');
let finishPlaytime,playtimeDone;
let finishMetrics;
let game;
let stopping = false;
let timer;
let streamDrains = [];
let pendingNotifications = 0;
const notify = message => {
    if (!process.connected) return;
    pendingNotifications++;
    try {
        process.send(message, () => { pendingNotifications--; });
    } catch {
        pendingNotifications--;
    }
};
const flushNotifications = () => new Promise(resolve => {
    const deadline = Date.now() + 2000;
    const check = () => {
        if (!pendingNotifications || Date.now() >= deadline) return resolve();
        setTimeout(check, 5);
    };
    check();
});
const bootstrap = setTimeout(() => process.exit(1), 15000);
function stop() {
    if (!game?.pid || stopping) return;
    stopping = true;
    if (process.platform === 'win32') {
        const killer = spawn('taskkill.exe', ['/pid', String(game.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' });
        killer.on('error', () => { game.kill(); });
        killer.on('exit', code => { if (code) game.kill(); });
    } else {
        try { process.kill(-game.pid, 'SIGTERM'); } catch { game.kill('SIGTERM'); }
        timer = setTimeout(() => { try { process.kill(-game.pid, 'SIGKILL'); } catch {} }, 5000);
        timer.unref();
    }
}
process.on('message', async message => {
    if (message.type === 'stop') { stop(); return; }
    if (message.type !== 'launch' || game) return;
    clearTimeout(bootstrap);
    const { executable, args, cwd, secret, launcherToken } = message;
    const secrets = [secret, launcherToken];
    const env = { ...process.env, NOVEX_LAUNCHER: 'novex' };
    delete env.NOVEX_LAUNCHER_TOKEN;
    if (typeof launcherToken === 'string' && launcherToken) env.NOVEX_LAUNCHER_TOKEN = launcherToken;
    try { game = spawn(executable, args, { cwd, env, detached: true, windowsHide: true, shell: false, stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch(error) { notify({type:'error',code:error.code,error:describeError(error,secrets)}); await flushNotifications(); if(process.connected) process.disconnect(); return; }
    streamDrains = [game.stdout, game.stderr].map(stream => new Promise(resolve => {
        stream.setEncoding('utf8');
        let pending = '';
        const emit = text => notify({ type: 'log', text: redact(text,secrets) });
        stream.on('data', chunk => {
            pending += chunk;
            let end;
            while ((end = pending.indexOf('\n')) >= 0) { emit(pending.slice(0, end + 1)); pending = pending.slice(end + 1); }
            if (pending.length > 1024 * 1024) pending = '[Novex] Oversized log line omitted.';
        });
        stream.once('end', () => { if (pending) emit(pending); resolve(); });
        stream.once('error', resolve);
    }));
    game.once('spawn', () => {finishPlaytime=recordPlaytime(message.playtime);finishMetrics=monitor(game.pid,cwd,message.heapMiB||4096);notify({ type: 'started', pid: game.pid });});
    game.once('error', error => notify({ type: 'error', code: error.code, error:describeError(error,secrets) }));
    game.once('exit',()=>{playtimeDone=finishPlaytime?.();});
    game.once('close', async (code, signal) => {
        await playtimeDone;
        await Promise.all(streamDrains);
        clearTimeout(timer);
        await finishMetrics?.(code,signal);
        notify({ type: 'closed', code, signal, stopping });
        await flushNotifications();
        if (process.connected) process.disconnect();
    });
});
process.on('disconnect', () => { clearTimeout(bootstrap);  });
