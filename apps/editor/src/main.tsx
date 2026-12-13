import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Auth, readAuthConfig } from "./auth/session";
import { App } from "./ui/App";
import { ConsentPage } from "./ui/ConsentPage";

// Une seule autre page : le consentement OAuth (Claude Code qui se connecte
// au serveur MCP). Tout le reste est l'éditeur.
const consent = window.location.pathname.replace(/\/+$/, "") === "/oauth/consent";

createRoot(document.getElementById("root")!).render(
  <StrictMode>{consent ? <ConsentPage auth={new Auth(readAuthConfig())} /> : <App />}</StrictMode>,
);
