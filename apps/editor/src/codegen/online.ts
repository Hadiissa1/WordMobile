/**
 * Ce qu'un écran prend au serveur, le même pour Flutter, Compose et SwiftUI :
 * les articles de la base, le client connecté, la commande et son paiement.
 * Voir docs/50 à 52.
 */
import { accountsIn, type AccountWord, type ScreenAccount } from "../model/account";
import type { Article } from "../model/article";
import type { Design } from "../model/types";
import { catalogOf, partOf, type Catalog, type Part, type ScreenCatalog } from "./catalog";
import type { Live } from "./common";
import { PAPER } from "./server";

export interface Online {
  catalog: ScreenCatalog | null;
  /** Les articles dessinés que la base connaît. */
  sold: ReadonlySet<string>;
  account: ScreenAccount | null;
}
/** Le projet a un serveur : ce qui en dépend, écran par écran. Sinon `null`. */
export function onlineOf(design: Design): { catalog: Catalog | null; accounts: Map<string, ScreenAccount> | null; of: (screen: string) => Online } | null {
  if (!design.services) return null;
  const catalog = catalogOf(design);
  const accounts = accountsIn(design);
  const sold = new Set([...(catalog?.rows.keys() ?? []), ...(catalog?.papers ?? [])]);
  return { catalog, accounts, of: (screen) => ({ catalog: catalog?.screens.get(screen) ?? null, sold, account: accounts?.get(screen) ?? null }) };
}

/** Ce qu'un texte du dessin devient. */
export type Said =
  | { by: "item"; part: Part }
  | { by: "line"; line: string }
  | { by: "paid" | "total" | "fee" | "placed" | "sheet" | "drawn" }
  | { by: "account"; word: AccountWord }
  | { by: "catalog"; id: string; part: Part };
/** `item` : on dessine la carte d'un article de la base, et non celle du design. */
export function saidBy(live: Live, online: Online | null, item: Article | null, id: string, text: string): Said {
  if (item) {
    const part = partOf({ id, type: "text", content: text }, item);
    return part ? { by: "item", part } : { by: "drawn" };
  }
  const { follows, totals, fees, receipts } = live.cart ?? {};
  const line = follows?.get(id);
  if (line !== undefined) return { by: "line", line };
  if (receipts?.has(id)) return { by: "paid" };
  if (totals?.has(id)) return { by: "total" };
  if (fees?.has(id)) return { by: "fee" };
  const word = online?.account?.says.get(id);
  if (word) return { by: "account", word };
  if (online && receipts?.size && PAPER.test(text)) return { by: "placed" };
  const said = online?.catalog?.parts.get(id);
  if (said) return { by: "catalog", ...said };
  return { by: live.sheet?.follows.has(id) ? "sheet" : "drawn" };
}

/** Les choix « Paiement à la livraison » de l'écran : le premier de ses boutons, et leur rang. */
export function laterOf(live: Live): { choice: Live["choices"][number]; at: number[] } | null {
  for (const choice of live.choices) {
    const at = choice.labels.flatMap((l, i) => (/livraison|esp[èe]ces|sur place|cash|on delivery/i.test(l) ? [i] : []));
    if (at.length && at.length < choice.labels.length) return { choice, at };
  }
  return null;
}

export type Field = "email" | "password" | "again" | "name" | "lastName";
/** Les champs du formulaire de connexion, dans l'ordre où l'écran les déclare. */
export function accountFields(account: ScreenAccount | null | undefined): Map<string, Field> {
  if (account?.forgot) return new Map([[account.forgot.email, "email"]]);
  const f = account?.form;
  if (!f) return new Map();
  const [first, last] = f.signUp ? f.names : [];
  const all: [string | undefined, Field][] = [[first, "name"], [last, "lastName"], [f.email, "email"], [f.password, "password"], [f.again, "again"]];
  return new Map(all.filter((x): x is [string, Field] => x[0] !== undefined));
}
