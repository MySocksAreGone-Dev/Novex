import ActivityPrivacy from '../components/ActivityPrivacy';
import Utilities from "../components/Utilities";
import { useDialogs } from "../components/Dialogs";
import NovexSelect from "../components/NovexSelect";
import UpdateNotice from "../components/UpdateNotice";
import MinecraftAccounts from "../components/MinecraftAccounts";
import LauncherSettings from "../components/LauncherSettings";
import Legal from "./Legal";
import { useEffect, useState } from "react";

const themeOptions = [
    {value:"violet",label:"Violet night"},
    {value:"midnight",label:"Midnight blue"},
    {value:"ocean",label:"Deep ocean"},
    {value:"forest",label:"Forest"},
    {value:"rose",label:"Rose dusk"},
    {value:"amber",label:"Amber"},
    {value:"graphite",label:"Graphite"},
    {value:"light",label:"Light"},
    {value:"system",label:"Follow system"}
];
function readTheme() {
    const stored=localStorage.getItem("novex-theme");
    if(stored==="dark")return "violet";
    return themeOptions.some(option=>option.value===stored)?stored:"violet";
}

export default function Settings() {

    const { confirm } = useDialogs();
    const [theme,setTheme]=useState(readTheme);
    const [showConsole, setShowConsole] =
        useState(
            localStorage.getItem(
                "novex-show-console"
            ) !== "false"
        );


    useEffect(() => {

        document.documentElement.setAttribute("data-theme",theme);
        localStorage.setItem("novex-theme",theme);

    }, [theme]);


    useEffect(() => {

        localStorage.setItem(
            "novex-show-console",
            String(showConsole)
        );

    }, [showConsole]);


    async function resetSettings() {

        const confirmed =
            await confirm(
                "Reset appearance and console preferences? Instances, accounts and storage will be kept."
            );

        if (!confirmed) {
            return;
        }

        localStorage.removeItem(
            "novex-theme"
        );

        localStorage.removeItem(
            "novex-close-to-tray"
        );

        localStorage.removeItem(
            "novex-show-console"
        );

        localStorage.setItem("novex-theme","violet");
        setTheme("violet");
        setShowConsole(true);

    }


    return (

        <div className="page">

            <div className="page-header">

                <div>

                    <h1>Settings</h1>

                    <p>
                        Customize your Novex Client.
                    </p>

                </div>

            </div>


            <MinecraftAccounts />
            <ActivityPrivacy />
            <LauncherSettings /><Utilities /><UpdateNotice settings />

            <section className="card appearance-settings"><h2>Appearance</h2><p>Choose a complete color theme for the launcher. Your choice stays on this computer.</p><div className="settings-field"><span>Theme</span><NovexSelect label="Theme" value={theme} onChange={setTheme} options={themeOptions} /></div><div className="theme-preview" aria-hidden="true"><span className="theme-preview-sidebar"/><span className="theme-preview-panel"><i/><i/><b/></span><span className="theme-preview-accent"/></div></section>


            <section className="card">

                <h2>
                    Minecraft
                </h2>

                <label
                    style={{
                        display: "flex",
                        gap: 10,
                        alignItems: "center"
                    }}
                >

                    <input
                        type="checkbox"
                        checked={showConsole}
                        onChange={e =>
                            setShowConsole(
                                e.target.checked
                            )
                        }
                    />

                    Show Minecraft console

                </label>

            </section>


            <section className="card">

                <h2>
                    Reset preferences
                </h2>

                <button
                    className="danger-button" onClick={() => void resetSettings()}
                >
                    Reset Settings
                </button>

            </section>

            <Legal />
        </div>

    );

}
