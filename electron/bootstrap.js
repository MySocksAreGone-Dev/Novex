// Application entry point. Keep static imports here minimal: ES modules load every static dependency
// before any code runs, and some dependencies of main.js touch process.stderr while loading.
import { repairStdio } from './safeStdio.js';

repairStdio();

// Awaited so Electron does not emit "ready" before main.js has registered its handlers.
await import('./main.js');
