/**
 * L'écran qu'on essaie : ce qui est tapé, choisi, allumé. L'état est tenu par
 * `LiveScreen` ; ici, ce que l'aperçu dessine en plus de l'écran. Les projets
 * générés ont les mêmes composants (kits, `SearchResults` et `Sent`).
 */
import { useEffect, useRef, type CSSProperties, type KeyboardEvent, type MouseEvent } from "react";
import { matches, type Behavior, type Choice, type Elsewhere } from "../model/behavior";
import type { CartLine, ScreenCart } from "../model/cart";
import type { Action } from "../model/links";
import { amountOf, withAmount } from "../model/money";
import { Icon } from "./icons";

export interface Live {
  behavior: Behavior;
  typed: (id: string) => string;
  type: (id: string, text: string) => void;
  picked: (choice: Choice) => number;
  pick: (choice: Choice, i: number) => void;
  /** Bascules allumées : id de l'icône, ou `<barre de titre>#<rang>`. */
  on: ReadonlySet<string>;
  toggle: (key: string) => void;
  /** Texte de la recherche. */
  query: string;
  /** Éléments que la recherche ou un filtre cache. */
  hidden: ReadonlySet<string>;
  /** On cherche ou on filtre, et rien ne reste. */
  none: boolean;
  elsewhere: Elsewhere[];
  sent: string[];
  send: () => void;
  /** Le panier, dans un écran qui en parle. */
  cart: {
    on: ScreenCart;
    added: CartLine[];
    empty: boolean;
    text: (id: string, text: string) => string;
    /** Ajoute l'article de ce bouton. */
    add: (id: string) => void;
    /** Un de plus, un de moins, ou 0 pour retirer. */
    change: (line: string, by: number) => void;
    /** Vide le panier, une fois payé. */
    clear: () => void;
  } | null;
  /** Un texte de l'écran, avec les réponses données plus tôt. */
  say: (id: string, text: string) => string;
  /** Bouton qui valide : garde les réponses, ou ajoute la ligne du formulaire. */
  submit: (id: string) => void;
  /** Lignes ajoutées par un formulaire, sous cet élément. */
  receiver: (after: string) => { form: string; into: string; opens?: Action; lines: Added[] } | undefined;
  /** Retire une ligne ajoutée. */
  removeLine: (form: string, line: number) => void;
  /** Carte ou ligne → article dont elle ouvre la fiche. */
  opens: ReadonlyMap<string, string>;
  /** Le même, pour un élément trouvé dans une autre page. */
  articleOf: (e: Elsewhere) => string | undefined;
  /** Bouton touché qui n'a ni lien ni effet. */
  inert: (label: string) => void;
}

/** Une ligne ajoutée, et son rang parmi toutes celles du formulaire. */
export interface Added {
  i: number;
  text: string;
}

type Color = (ref: string, fallback: string) => string;

/** Au-delà, on précise sa recherche. */
const MAX_SHOWN = 5;

export function SearchResults({ live, color, font, onOpen }: { live: Live; color: Color; font: (ref: string) => CSSProperties; onOpen: (screenId: string, article?: string) => void }) {
  const query = live.query.trim();
  const found = query ? live.elsewhere.filter((e) => matches(e.text, query)).slice(0, MAX_SHOWN) : [];
  if (!live.none && !found.length) return null;
  const muted = color("color.muted", "#6B7280");
  return (
    <div className="wm-results" role="status">
      {live.none ? <span style={{ ...font("font.body"), color: muted }}>{query ? `Aucun résultat ici pour « ${query} ».` : "Aucun résultat."}</span> : null}
      {found.length ? <span style={{ ...font("font.caption"), color: muted }}>Dans les autres pages</span> : null}
      {found.map((e) => {
        const open = () => onOpen(e.to ?? e.screenId, live.articleOf(e));
        return (
          <div
            key={`${e.screenId}-${e.id}`}
            className="wm-result wm-link"
            role="link"
            tabIndex={0}
            style={{ borderTop: `1px solid ${color("color.border", "#E5E7EB")}` }}
            onClick={(ev) => {
              ev.stopPropagation();
              open();
            }}
            onKeyDown={(ev: KeyboardEvent) => {
              if (ev.key !== "Enter") return;
              ev.stopPropagation();
              open();
            }}
          >
            <span>
              <span style={{ ...font("font.body"), color: color("color.text", "#111827") }}>{e.title}</span>
              <span style={{ ...font("font.caption"), color: muted }}>{e.screenName}</span>
            </span>
            <span style={{ color: muted, display: "inline-flex" }}>
              <Icon name="chevron-right" size={20} />
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** Les articles ajoutés pendant l'essai, sous ceux du design. */
export function CartLines({ cart, color, font }: { cart: NonNullable<Live["cart"]>; color: Color; font: (ref: string) => CSSProperties }) {
  const muted = color("color.muted", "#6B7280");
  const ink = color("color.text", "#111827");
  if (cart.empty) return <span style={{ ...font("font.body"), color: muted }}>Votre panier est vide.</span>;
  return cart.added.map((l) => (
    <div key={l.id} className="wm-cart-line" style={{ borderTop: `1px solid ${color("color.border", "#E5E7EB")}` }}>
      <span>
        <span style={{ ...font("font.body"), color: ink }}>{l.title}</span>
        <span style={{ ...font("font.caption"), color: muted }}>{l.option ? `${l.option}, quantité ${l.quantity}` : `Quantité ${l.quantity}`}</span>
      </span>
      <span style={{ ...font("font.body"), color: ink }}>{withAmount(l.price, amountOf(l.price) * l.quantity)}</span>
      <button
        type="button"
        aria-label={`Retirer ${l.title}`}
        style={{ color: muted }}
        onClick={(e) => {
          e.stopPropagation();
          cart.change(l.id, 0);
        }}
      >
        <Icon name="trash" size={20} />
      </button>
    </div>
  ));
}

/** Les lignes ajoutées par un formulaire, sous celles du design. */
export function AddedLines({ lines, onOpen, onRemove, color, font }: { lines: Added[]; onOpen?: (text: string) => void; onRemove: (i: number) => void; color: Color; font: (ref: string) => CSSProperties }) {
  const muted = color("color.muted", "#6B7280");
  return lines.map(({ i, text }) => {
    const [title, detail] = text.split("\n");
    return (
      <div key={`wm-added-${i}`} className="wm-cart-line" style={{ borderTop: `1px solid ${color("color.border", "#E5E7EB")}` }}>
        <span
          {...(onOpen && {
            role: "button",
            tabIndex: 0,
            style: { cursor: "pointer" },
            onClick: (e: MouseEvent) => {
              e.stopPropagation();
              onOpen(text);
            },
            onKeyDown: (e: KeyboardEvent) => {
              if (e.key !== "Enter") return;
              e.stopPropagation();
              onOpen(text);
            },
          })}
        >
          <span style={{ ...font("font.body"), color: color("color.text", "#111827") }}>{title}</span>
          {detail ? <span style={{ ...font("font.caption"), color: muted }}>{detail}</span> : null}
        </span>
        <button
          type="button"
          aria-label={`Retirer ${title}`}
          style={{ color: muted }}
          onClick={(e) => {
            e.stopPropagation();
            onRemove(i);
          }}
        >
          <Icon name="trash" size={20} />
        </button>
      </div>
    );
  });
}

/** Les messages envoyés pendant l'essai, à droite. */
export function Sent({ messages, color, font }: { messages: string[]; color: Color; font: CSSProperties }) {
  const last = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (messages.length) last.current?.scrollIntoView?.({ block: "nearest" });
  }, [messages.length]);
  if (!messages.length) return null;
  return (
    <div className="wm-sent" ref={last}>
      {messages.map((m, i) => (
        <span key={i} style={{ ...font, background: color("color.primary", "#2563EB"), color: color("color.onPrimary", "#FFFFFF") }}>
          {m}
        </span>
      ))}
    </div>
  );
}
