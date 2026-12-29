import AppearancePage from './pages/Appearance';
import UpdateNotice from './components/UpdateNotice';
import InstanceImport from './components/InstanceImport';
import AccountSwitcher from "./components/AccountSwitcher";
import ActivityPanel from "./components/ActivityPanel";
import { useDialogs } from "./components/Dialogs";
import { updateInstance } from "./services/instances";
import Settings from "./pages/Settings";
import { useEffect, useState, type ReactNode } from "react";
import "./index.css";

import Instances from "./pages/Instances";
import Home from "./pages/Home";
import Mods from "./pages/Mods";

import Files from "./pages/Files";
import Modpacks from "./pages/Modpacks";
import InstanceEditor from "./pages/InstanceEditor";

import {
    getInstances,
    type MinecraftInstance
} from "./services/instances";



type Page =
    | "skins" | "capes"
    | "home"
    | "instances"
    | "mods"
    | "modpacks"
    | "files"

    | "settings"
    | "instance";


function App() {
    useEffect(()=>{void window.novex.instanceStates(getInstances()).then(states=>{for(const state of states)updateInstance(state.id,{status:state.status});refreshInstances();}).catch(()=>{});},[]);
    const {notice}=useDialogs();
    async function play(instance:MinecraftInstance) {
        try { const instanceDirectory=await window.novex.instances.getDirectory(instance);
            await window.novex.minecraft.launch({instanceDirectory,version:instance.minecraftVersion,loader:instance.loader,instanceId:instance.id,name:instance.name});
            updateInstance(instance.id,{lastPlayedAt:Date.now()});refreshInstances();
        } catch(error){void notice(error instanceof Error?error.message:'Unable to launch Minecraft.');}
    }
    useEffect(()=>{const refresh=()=>refreshInstances();window.addEventListener('novex-instances',refresh);return()=>window.removeEventListener('novex-instances',refresh);},[]);


    const [page, setPage] =
        useState<Page>("home");

    useEffect(() => { document.querySelector(".content")?.scrollTo({ top: 0 }); }, [page]);

    const [instances, setInstances] =
        useState<MinecraftInstance[]>(
            getInstances()
        );

    const [
        selectedInstance,
        setSelectedInstance
    ] = useState<MinecraftInstance | null>(
        null
    );


    function refreshInstances() {

        setInstances(
            getInstances()
        );

    }


    function openInstance(
        instance: MinecraftInstance
    ) {

        setSelectedInstance(instance);
        setPage("instance");

    }


    function nav(next: Page) {

        setPage(next);

    }


    function refreshSelectedInstance() {

        refreshInstances();

        if (!selectedInstance) {
            return;
        }

        const fresh =
            getInstances().find(
                instance =>
                    instance.id ===
                    selectedInstance.id
            );

        if (fresh) {

            setSelectedInstance(fresh);

        }

    }


    const pageInfo: Record<Page, {
        title: string;
        description: string;
    }> = {

        skins:{title:"Skins",description:"Minecraft appearance"},
        capes:{title:"Capes",description:"Minecraft and Novex capes"},
        home: {
            title: "Home",
            description: "Welcome back to Novex"
        },

        instances: {
            title: "Instances",
            description: "Manage your Minecraft installations"
        },

        instance: {
            title: selectedInstance?.name || "Instance",
            description: "Instance management"
        },

        mods: {
            title: "Mods",
            description: "Discover and manage your mods"
        },

        modpacks: {
            title: "Modpacks",
            description: "Browse and manage modpacks"
        },

        files: {
            title: "Files",
            description: "Manage your Minecraft files"
        },

        settings: {
            title: "Settings",
            description: "Configure your Novex client"
        }

    };


    return (

        <div className="app-shell">
            <InstanceImport onChanged={()=>setInstances(getInstances())} />



            <aside className="sidebar">

                <button
                    className="sidebar-brand"
                    onClick={() => nav("home")}
                >

                    <div className="brand-mark">
                        N
                    </div>

                    <div className="brand-copy">

                        <div className="brand-name">
                            NOVEX
                        </div>

                        <div className="brand-label">
                            MINECRAFT CLIENT
                        </div>

                    </div>

                </button>


                <nav className="sidebar-navigation">

                    <div className="sidebar-section">

                        <div className="sidebar-section-title">
                            Play
                        </div>

                        <NavItem
                            icon={<HomeIcon />}
                            label="Home"
                            active={page === "home"}
                            onClick={() => nav("home")}
                        />

                        <NavItem
                            icon={<CubeIcon />}
                            label="Instances"
                            active={
                                page === "instances" ||
                                page === "instance"
                            }
                            onClick={() => nav("instances")}
                        />
                    </div>


                    <div className="sidebar-section">

                        <div className="sidebar-section-title">
                            Library
                        </div>

                        <NavItem
                            icon={<PuzzleIcon />}
                            label="Mods"
                            active={page === "mods"}
                            onClick={() => nav("mods")}
                        />

                        <NavItem
                            icon={<PackageIcon />}
                            label="Modpacks"
                            active={page === "modpacks"}
                            onClick={() => nav("modpacks")}
                        />

                        <NavItem
                            icon={<FolderIcon />}
                            label="Files"
                            active={page === "files"}
                            onClick={() => nav("files")}
                        />

                    </div>


                    <div className="sidebar-section"><div className="sidebar-section-title">Customize</div><NavItem icon={<CubeIcon />} label="Skins" active={page === "skins"} onClick={()=>nav("skins")} /><NavItem icon={<LayersIcon />} label="Capes" active={page === "capes"} onClick={()=>nav("capes")} /></div>

                </nav>


                <div className="sidebar-footer">

                    <NavItem
                        icon={<SettingsIcon />}
                        label="Settings"
                        active={page === "settings"}
                        onClick={() => nav("settings")}
                    />


                    <AccountSwitcher onManage={()=>nav("settings")} />

                </div>

            </aside>




            <div className="app-main">



                <header className="topbar">

                    <div className="topbar-page">

                        <div className="topbar-title">
                            {pageInfo[page].title}
                        </div>

                        <div className="topbar-description">
                            {pageInfo[page].description}
                        </div>

                    </div>


                    <div className="topbar-actions">
                        <ActivityPanel onOpen={openInstance} onPlay={instance=>void play(instance)} />

                        <div className="topbar-status">

                            <span className="status-dot online" />

                            Novex

                        </div>

                    </div>

                </header>




                <main className="content">
                    {page!=='settings'&&<UpdateNotice/>}
                    {(page === 'skins' || page === 'capes') && <AppearancePage key={page} kind={page} onManage={()=>nav('settings')}/> }


                    {page === "home" && (

                        <Home
                            instances={instances}
                            onPlay={instance=>void play(instance)}
                            onOpenInstances={() =>
                                nav("instances")
                            }
                            onOpenMods={() =>
                                nav("mods")
                            }
                            onOpenInstance={
                                openInstance
                            }
                        />

                    )}


                    {page === "instances" && (

                        <Instances
                            instances={instances}
                            onInstancesChanged={
                                refreshInstances
                            }
                            onEditInstance={
                                openInstance
                            }
                        />

                    )}


                    {page === "instance" && (

                        selectedInstance ? (

                            <InstanceEditor
                                instance={
                                    selectedInstance
                                }
                                onBack={() =>
                                    nav("instances")
                                }
                                onInstancesChanged={
                                    refreshSelectedInstance
                                }
                                onPlay={()=>void play(selectedInstance)}
                            />

                        ) : (

                            <EmptyInstance />

                        )

                    )}


                    {page === "mods" && (

                        <Mods
                            instances={instances}
                        />

                    )}


                    {page === "modpacks" && (

                        <Modpacks
                            instances={instances}
                        />

                    )}


                    {page === "files" && (

                        <Files
                            instances={instances}
                        />

                    )}


                    {page === "settings" && (

                        <Settings />

                    )}

                </main>

            </div>

        </div>

    );

}




function NavItem({

    icon,
    label,
    active,
    onClick

}: {

    icon: ReactNode;
    label: string;
    active: boolean;
    onClick: () => void;

}) {

    return (

        <button
            className={
                `sidebar-nav-item ${
                    active ? "active" : ""
                }`
            }
            onClick={onClick}
            aria-label={label}
            title={label}
            aria-current={active ? "page" : undefined}
        >

            <span className="sidebar-nav-icon">
                {icon}
            </span>

            <span className="sidebar-nav-label">
                {label}
            </span>

        </button>

    );

}




function EmptyInstance() {

    return (

        <div className="empty-page">

            <div className="empty-page-icon">
                <CubeIcon />
            </div>

            <div className="eyebrow">
                NOVEX CLIENT
            </div>

            <h1>
                No instance selected
            </h1>

            <p>
                Select an instance to open
                the instance editor.
            </p>

        </div>

    );

}




function Icon({
    children
}: {
    children: ReactNode;
}) {

    return (

        <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
        >
            {children}
        </svg>

    );

}


function HomeIcon() {

    return (
        <Icon>
            <path d="M3 10.5 12 3l9 7.5" />
            <path d="M5 9.5V21h14V9.5" />
            <path d="M9 21v-6h6v6" />
        </Icon>
    );

}


function CubeIcon() {

    return (
        <Icon>
            <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" />
            <path d="m4 7.5 8 4.5 8-4.5" />
            <path d="M12 12v9" />
        </Icon>
    );

}


function PuzzleIcon() {

    return (
        <Icon>
            <path d="M19 13h2v-3h-3V7h-3V4h-3v2H9v3H6v3H3v3h3v3h3v3h3v-3h3v-3h3v-2Z" />
        </Icon>
    );

}


function PackageIcon() {

    return (
        <Icon>
            <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" />
            <path d="m4 7.5 8 4.5 8-4.5" />
            <path d="M12 12v9" />
            <path d="m8 5 8 4.5" />
        </Icon>
    );

}


function FolderIcon() {

    return (
        <Icon>
            <path d="M3 6.5h7l2 2h9v10H3v-12Z" />
        </Icon>
    );

}


function LayersIcon() {

    return (
        <Icon>
            <path d="m12 3 9 5-9 5-9-5 9-5Z" />
            <path d="m3 12 9 5 9-5" />
            <path d="m3 16 9 5 9-5" />
        </Icon>
    );

}


function SettingsIcon() {

    return (
        <Icon>
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-1.42 1.42-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1 1.55V20h-2v-.09a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.88.34l-.06.06-1.42-1.42.06-.06A1.7 1.7 0 0 0 8.6 15a1.7 1.7 0 0 0-1.55-1H7v-2h.05a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.88l-.06-.06 1.42-1.42.06.06a1.7 1.7 0 0 0 1.88.34 1.7 1.7 0 0 0 1-1.55V6h2v.49a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.88-.34l.06-.06 1.42 1.42-.06.06a1.7 1.7 0 0 0-.34 1.88 1.7 1.7 0 0 0 1.55 1H20v2h-.6a1.7 1.7 0 0 0-0 1Z" />
        </Icon>
    );

}


export default App;
