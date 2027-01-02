import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { showAppearance } from "./model/appearance";
import { draftName } from "./model/draft";

// Huit pages. Chacune ne charge que son code : le téléphone n'a besoin ni
// de l'éditeur ni du validateur WebAssembly.
/**
 * `/` mène à la page d'accueil tant que rien n'est commencé. Un retour de
 * connexion porte une fin d'adresse : c'est l'éditeur qui le reçoit.
 */
const nothingStarted = () => !draftName() && !window.location.search && !/(access_token|error)=/.test(window.location.hash);

async function home(): Promise<ReactNode> {
  const { HomePage } = await import("./ui/HomePage");
  return <HomePage />;
}

async function page(): Promise<ReactNode> {
  const path = window.location.pathname.replace(/\/+$/, "");
  switch (path) {
    // Consentement OAuth (Claude Code qui se connecte au serveur MCP).
    case "/oauth/consent": {
      const [{ ConsentPage }, { Auth, readAuthConfig }] = await Promise.all([import("./ui/ConsentPage"), import("./auth/session")]);
      return <ConsentPage auth={new Auth(readAuthConfig())} />;
    }
    // Aperçu sur téléphone, ouvert par le QR code (étape 11).
    case "/telephone": {
      const { PhonePage } = await import("./ui/PhonePage");
      // Un nouveau QR code visé dans le même onglet ne change que la fin de l'adresse.
      window.addEventListener("hashchange", () => window.location.reload());
      return <PhonePage secret={window.location.hash.slice(1)} />;
    }
    // L'espace client : projets, connecteurs, activité, compte (docs/58).
    case "/espace": {
      const { AccountPage } = await import("./ui/AccountPage");
      if (new URLSearchParams(window.location.search).has("exemple")) {
        const { exampleAccount } = await import("./ui/exampleAccount");
        return <AccountPage {...exampleAccount()} />;
      }
      return <AccountPage />;
    }
    // Relier GitHub, et le retour de GitHub (docs/48).
    case "/github": {
      const { GitHubPage, takeGitHubReturn } = await import("./ui/GitHubPage");
      return <GitHubPage back={takeGitHubReturn()} />;
    }
    // Ce que WordMobile sait de chacun (docs/16, connexion avec Google).
    case "/confidentialite": {
      const { PrivacyPage } = await import("./ui/PrivacyPage");
      return <PrivacyPage />;
    }
    // Toutes les vidéos d'explication, rangées par parties (docs/61).
    case "/pas-a-pas": {
      const { StepsPage } = await import("./ui/StepsPage");
      return <StepsPage />;
    }
    case "/accueil":
      return home();
    default: {
      if (path === "" && nothingStarted()) return home();
      const { App } = await import("./ui/App");
      return <App />;
    }
  }
}

showAppearance();
const root = createRoot(document.getElementById("root")!);
void page().then((node) => root.render(<StrictMode>{node}</StrictMode>));
