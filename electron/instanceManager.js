import fs from "fs/promises";
import path from "path";
import { app } from "electron";
import { getSettings } from "./settings.js";
import { safeSegment, assertNoSymlinks } from "./pathSafety.js";
import { atomicWriteFile } from "./transfer.js";
const issuedDirectories = new Set();
let registry;
let registryLoading;
let registryWrites = Promise.resolve();
async function loadRegistry() {
    if (registry) return;
    if (registryLoading) return registryLoading;
    registryLoading = readRegistry();
    try { await registryLoading; } finally { registryLoading = undefined; }
}
async function readRegistry() {
    if (!registry) {
        try { registry = JSON.parse(await fs.readFile(path.join(app.getPath('userData'), 'instance-paths.json'), 'utf8')); }
        catch (error) { if (error.code !== 'ENOENT') throw new Error('Instance path registry is unreadable. Restore instance-paths.json.'); registry = {}; }
    }
}
async function remember(id, directory) {
    registry[id] = directory;
    await fs.mkdir(app.getPath('userData'), { recursive: true });
    registryWrites = registryWrites.catch(() => {}).then(async () => {
        const file = path.join(app.getPath('userData'), 'instance-paths.json');
        await fs.writeFile(file + '.tmp', JSON.stringify(registry, null, 2));
        await fs.rename(file + '.tmp', file);
    });
    await registryWrites;
    issuedDirectories.add(directory);
    return directory;
}
export function validateInstanceDirectory(directory) {
    if (typeof directory !== 'string' || !issuedDirectories.has(path.resolve(directory))) throw new Error('Select a registered Novex instance first.');
    return assertNoSymlinks(directory);
}

async function getInstancesDirectory() {
    return (await getSettings()).instancesDirectory;
}
async function ensureInstancesDirectory() {
    await fs.mkdir(assertNoSymlinks(await getInstancesDirectory()), { recursive: true });
}

export async function writeNovexMarker(directory) {
    const root = assertNoSymlinks(directory);
    await atomicWriteFile(path.join(root, 'novex-launcher.json'), JSON.stringify({ id: 'novex', schemaVersion: 1 }));
}

function sanitizeName(name) {
    return String(name)
        .replace(/[<>:"/\\|?*]/g, "")
        .trim();
}

async function getInstancePath(instance) {
    if (!instance || typeof instance.name !== 'string' || instance.name.length > 160) throw new Error('Invalid instance.');
    if (typeof instance.id !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(instance.id)) throw new Error('Invalid instance ID.');
    const safeName = sanitizeName(instance.name);
    safeSegment(safeName, 'instance name');
    await loadRegistry();
    if (Object.hasOwn(registry, instance.id)) {
        const directory = assertNoSymlinks(registry[instance.id]);
        issuedDirectories.add(directory);
        return directory;
    }

    const roots = [...new Set([path.join(app.getPath('userData'), 'instances'), await getInstancesDirectory()])];
    for (const root of roots) {
        for (const name of await fs.readdir(root).catch(() => [])) {
            if (name.endsWith('-' + instance.id)) return remember(instance.id, assertNoSymlinks(path.join(root, name)));
        }
    }
    const root = await getInstancesDirectory();
    let directory = assertNoSymlinks(path.join(root, safeName));
    let suffix = 2;
    while (true) {
        try {
            const metadata = JSON.parse(await fs.readFile(path.join(directory, 'instance.json'), 'utf8'));
            if (metadata.id === instance.id) return remember(instance.id, directory);
        } catch (error) {
            if (error.code !== 'ENOENT') throw error;
            try { await fs.access(directory); }
            catch (directoryError) { if (directoryError.code === 'ENOENT') return remember(instance.id, directory); throw directoryError; }
        }
        directory = assertNoSymlinks(path.join(root, `${safeName} (${suffix++})`));
    }
}

export async function createInstanceDirectory(instance) {

    await ensureInstancesDirectory();

    const instanceDirectory =
        await getInstancePath(instance);

    await fs.mkdir(
        instanceDirectory,
        {
            recursive: true
        }
    );

    const directories = [
        "mods",
        "config",
        "saves",
        "resourcepacks",
        "shaderpacks",
        "screenshots"
    ];

    for (const directory of directories) {

        await fs.mkdir(
            path.join(
                instanceDirectory,
                directory
            ),
            {
                recursive: true
            }
        );
    }

    await writeNovexMarker(instanceDirectory);

    await fs.writeFile(
        path.join(
            instanceDirectory,
            "instance.json"
        ),
        JSON.stringify(
            instance,
            null,
            2
        ),
        "utf8"
    );

    return instanceDirectory;
}

export async function deleteInstanceDirectory(instance) {

    await ensureInstancesDirectory();

    const instanceDirectory =
        await getInstancePath(instance);

    await fs.rm(
        instanceDirectory,
        {
            recursive: true,
            force: true
        }
    );
}

export async function getInstanceDirectory(instance) {

    await ensureInstancesDirectory();

    return await getInstancePath(instance);
}
export async function registeredDirectories() { await loadRegistry(); return [...new Set(Object.values(registry))].map(assertNoSymlinks); }


export async function createSharedInstanceDirectory(instance, selectedRoot) {
    await loadRegistry();
    if(Object.hasOwn(registry,instance.id))throw new Error('Instance identity already exists.');
    const root=assertNoSymlinks(selectedRoot||await getInstancesDirectory());
    await fs.mkdir(root,{recursive:true});
    const name=safeSegment(instance.name,'instance name');
    let directory=assertNoSymlinks(path.join(root,name));
    let suffix=2;
    while(true){
        try{await fs.mkdir(directory);break;}
        catch(error){if(error.code!=='EEXIST')throw error;directory=assertNoSymlinks(path.join(root,`${name} (${suffix++})`));}
    }
    await remember(instance.id,directory);
    return createInstanceDirectory(instance);
}
