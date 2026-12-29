import DialogProvider from "./components/Dialogs";
import LegalGate from "./components/LegalGate";
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import "./ui.css";
import "./redesign.css";

const availableThemes = new Set(["violet","midnight","ocean","forest","rose","amber","graphite","light","system"]);
const storedTheme=localStorage.getItem("novex-theme");
document.documentElement.dataset.theme=storedTheme==="dark"?"violet":storedTheme&&availableThemes.has(storedTheme)?storedTheme:"violet";

for (const key of Object.keys(localStorage)) {
    if (/^sb-[a-z0-9]+-auth-token$/i.test(key)) localStorage.removeItem(key);
}

ReactDOM.createRoot(
    document.getElementById("root")!
).render(
    <React.StrictMode>
        <DialogProvider><LegalGate><App /></LegalGate></DialogProvider>
    </React.StrictMode>
);
