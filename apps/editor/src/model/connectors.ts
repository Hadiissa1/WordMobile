/** Les applications que la personne peut relier à WordMobile, et celles qui le sont déjà. */
import type { OAuthGrant } from "../auth/session";

export type ConnectorId = "claude" | "chatgpt" | "claude-code";

export interface Connector {
  id: ConnectorId;
  name: string;
  about: string;
}

export const CONNECTORS: readonly Connector[] = [
  { id: "claude", name: "Claude", about: "Demandez un écran dans Claude, il se dessine dans votre projet." },
  { id: "chatgpt", name: "ChatGPT", about: "La même chose depuis ChatGPT, sur son site web." },
  { id: "claude-code", name: "Claude Code", about: "Applique vos écrans dans le vrai code de votre application." },
];

/** D'après le nom que l'application a déclaré en se connectant ; `null` : une autre application. */
export function connectorOf(name: string): ConnectorId | null {
  if (/claude[\s_-]*code/i.test(name)) return "claude-code";
  if (/claude/i.test(name)) return "claude";
  if (/chat\s*gpt|openai/i.test(name)) return "chatgpt";
  return null;
}

/** Les accès donnés, rangés par application. */
export function sortGrants(grants: readonly OAuthGrant[]): { known: Record<ConnectorId, OAuthGrant[]>; others: OAuthGrant[] } {
  const known: Record<ConnectorId, OAuthGrant[]> = { claude: [], chatgpt: [], "claude-code": [] };
  const others: OAuthGrant[] = [];
  for (const g of grants) {
    const id = connectorOf(g.name);
    (id ? known[id] : others).push(g);
  }
  return { known, others };
}
