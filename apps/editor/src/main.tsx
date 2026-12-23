import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";

// Trois pages. Chacune ne charge que son code : le téléphone n'a besoin ni
// de l'éditeur ni du validateur WebAssembly.
async function page(): Promise<ReactNode> {
  switch (window.location.pathname.replace(/\/+$/, "")) {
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
    default: {
      const { App } = await import("./ui/App");
      return <App />;
    }
  }
}

const root = createRoot(document.getElementById("root")!);
void page().then((node) => root.render(<StrictMode>{node}</StrictMode>));
