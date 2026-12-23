/**
 * Onglet « Relire » (étape 13) : les changements proposés par l'IA, comme les
 * révisions de Word. Au centre ([`ReviewView`]), l'écran avec ce qui arrive
 * surligné et ce qui part barré ; à droite ([`ReviewPanel`]), chaque
 * changement avec « Accepter » et « Refuser ».
 *
 * Rien n'entre dans le design sans un « Accepter ».
 */
import { useEffect, useMemo, useState } from "react";
import type { ChangeKind } from "../model/history";
import { countUnits, itemAt, reviewItems, reviewViews, type Markup, type Review, type ReviewItem, type Unit } from "../model/review";
import type { Theme } from "../model/tokens";
import { DEVICES, type Design } from "../model/types";
import { ScreenView } from "../render/Renderer";
import { StyleMemoryBox, type StyleMemoryState } from "./StyleMemory";
import { usePhoneScale } from "./usePhoneScale";

const KIND_NAMES: Record<ChangeKind, string> = { added: "ajouté", removed: "retiré", changed: "modifié", moved: "déplacé" };
const plural = (n: number) => `${n} changement${n > 1 ? "s" : ""}`;

export interface ReviewState {
  /** La relecture de l'écran ouvert, s'il y en a une. */
  review: Review | null;
  items: ReviewItem[];
  /** Nombre de changements à relire, par écran. */
  counts: ReadonlyMap<string, number>;
  total: number;
  picked: string | null;
  pick: (id: string | null) => void;
}

export function useReview(design: Design, reviews: Review[], screenId: string | undefined): ReviewState {
  const [picked, pick] = useState<string | null>(null);
  const all = useMemo(() => {
    const out = new Map<string, { review: Review; items: ReviewItem[] }>();
    for (const review of reviews) {
      const screen = design.screens.find((s) => s.id === review.screenId);
      const items = screen ? reviewItems(review, screen.root) : [];
      if (items.length) out.set(review.screenId, { review, items });
    }
    return out;
  }, [design, reviews]);
  const counts = useMemo(() => new Map([...all].map(([id, { items }]) => [id, countUnits(items)])), [all]);
  const here = screenId === undefined ? undefined : all.get(screenId);
  const items = here?.items ?? [];
  return { review: here?.review ?? null, items, counts, total: [...counts.values()].reduce((a, b) => a + b, 0), picked: items.some((i) => i.id === picked) ? picked : null, pick };
}

type Look = "marks" | "before" | "after";
const LOOKS: { value: Look; label: string }[] = [
  { value: "marks", label: "Avec les marques" },
  { value: "before", label: "Avant" },
  { value: "after", label: "Tout accepté" },
];

export function ReviewView({ state, design, screenIndex, theme }: { state: ReviewState; design: Design; screenIndex: number; theme: Theme }) {
  const [look, setLook] = useState<Look>("marks");
  const screen = design.screens[screenIndex];
  const device = DEVICES[screen.device] ?? DEVICES["iphone-15"];
  const { box, scale } = usePhoneScale(device);
  const { review, items, picked, pick } = state;
  const views = useMemo(() => (review ? reviewViews(design, review, items) : null), [design, review, items]);
  const before: Markup = { root: screen.root, tokens: design.tokens, marks: new Map() };
  const shown = !views || look === "before" ? before : look === "after" ? views.after : views.marked;

  // L'élément choisi dans la liste peut être plus bas dans le défilement.
  useEffect(() => {
    if (!picked) return;
    const el = [...(box.current?.querySelectorAll<HTMLElement>("[data-wm-id]") ?? [])].find((n) => n.dataset.wmId === picked);
    el?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [picked, box, look]);

  return (
    <>
      {views ? (
        <div className="check-bar" role="toolbar" aria-label="Affichage des changements">
          {LOOKS.map((l) => (
            <button key={l.value} type="button" aria-pressed={look === l.value} onClick={() => setLook(l.value)}>
              {l.label}
            </button>
          ))}
        </div>
      ) : null}
      <div className="canvas" ref={box} onClick={() => pick(null)}>
        <div className="phone review-phone" style={{ width: device.width, height: device.height, transform: `scale(${scale})` }} data-theme={theme}>
          <ScreenView root={shown.root} tokens={shown.tokens} theme={theme} marks={shown.marks} selected={picked} onSelect={(id) => pick(views ? itemAt(shown.root, items, id) : null)} />
        </div>
      </div>
    </>
  );
}

export function ReviewPanel({
  state,
  design,
  screenIndex,
  taste,
  onDecide,
  onScreen,
  onAskAi,
}: {
  state: ReviewState;
  design: Design;
  screenIndex: number;
  /** Mémoire du style (étape 15). */
  taste: StyleMemoryState;
  onDecide: (units: Unit[] | "all", accept: boolean) => void;
  onScreen: (index: number) => void;
  onAskAi: () => void;
}) {
  const { review, items, counts, picked, pick } = state;
  const screen = design.screens[screenIndex];
  const others = design.screens.map((s, index) => ({ s, index, n: counts.get(s.id) ?? 0 })).filter((o) => o.n && o.index !== screenIndex);
  const general = review?.why.filter((w) => !w.id || !items.some((i) => i.id === w.id)) ?? [];

  const decideItem = (item: ReviewItem, units: Unit[], accept: boolean) => {
    // Un élément réglé laisse la place au suivant : on relit sans revenir à la liste.
    if (units.length === item.units.length) {
      const at = items.indexOf(item);
      pick((items[at + 1] ?? items[at - 1])?.id ?? null);
    }
    onDecide(units, accept);
  };
  const buttons = (item: ReviewItem, units: Unit[], what: string) => (
    <span className="review-actions">
      <button type="button" className="accept" aria-label={`Accepter : ${what}`} onClick={() => decideItem(item, units, true)}>
        ✓ Accepter
      </button>
      <button type="button" className="refuse" aria-label={`Refuser : ${what}`} onClick={() => decideItem(item, units, false)}>
        ✕ Refuser
      </button>
    </span>
  );

  return (
    <div className="review-panel">
      <header className="inspector-head">
        <strong>Relire</strong>
        <span className="term">{screen.name}</span>
      </header>
      {items.length ? (
        <>
          <p className="notice" role="status">
            {plural(countUnits(items))} à relire. Le design ne change que si vous acceptez.
          </p>
          <div className="row-fields">
            <button type="button" className="primary" onClick={() => onDecide("all", true)}>
              Tout accepter
            </button>
            <button type="button" className="danger" onClick={() => onDecide("all", false)}>
              Tout refuser
            </button>
          </div>
          <ul className="review-list" aria-label="Changements à relire">
            {items.map((item) => (
              <li key={item.id} className={`review-item ${item.kind}${item.id === picked ? " picked" : ""}`} aria-current={item.id === picked || undefined}>
                <div className="review-head">
                  <span className={`history-kind ${item.kind}`}>{KIND_NAMES[item.kind]}</span>
                  <button type="button" className="link" onClick={() => pick(item.id === picked ? null : item.id)}>
                    <code>{item.id}</code>
                  </button>
                </div>
                {item.why.map((w) => (
                  <p key={w} className="small muted">
                    {w}
                  </p>
                ))}
                {item.units.length === 1 ? (
                  <p className="small">{item.units[0].text}</p>
                ) : (
                  <ul className="review-units">
                    {item.units.map(({ unit, text }) => (
                      <li key={`${unit.on} ${unit.on === "field" ? unit.field : ""}`}>
                        <span className="small">{text}</span>
                        <span className="review-one">
                          <button type="button" className="accept" aria-label={`Accepter seulement : ${text}`} title="Accepter seulement ce point" onClick={() => decideItem(item, [unit], true)}>
                            ✓
                          </button>
                          <button type="button" className="refuse" aria-label={`Refuser seulement : ${text}`} title="Refuser seulement ce point" onClick={() => decideItem(item, [unit], false)}>
                            ✕
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {buttons(item, item.units.map((u) => u.unit), item.id)}
              </li>
            ))}
          </ul>
          {general.length ? (
            <details>
              <summary className="small">Autres explications de l'IA</summary>
              <ul className="ai-changes">
                {general.map((w, n) => (
                  <li key={n}>
                    {w.id ? <code>{w.id}</code> : null} {w.why}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          <p className="muted small">Chaque décision s'annule avec Ctrl+Z. En attendant, vous pouvez continuer à modifier l'écran dans les autres onglets.</p>
        </>
      ) : (
        <>
          <p className="notice" role="status">
            Aucun changement à relire sur cet écran.
          </p>
          <p className="small">Demandez à l'IA de restyler ou de modifier l'écran : ses changements s'affichent ici, surlignés ou barrés, et vous les acceptez ou refusez un par un.</p>
          <button type="button" onClick={onAskAi}>
            Demander à l'IA
          </button>
        </>
      )}
      {others.length ? (
        <>
          <h4>Autres écrans</h4>
          <ul className="flow-links">
            {others.map(({ s, index, n }) => (
              <li key={s.id}>
                <span>{s.name}</span>
                <button type="button" onClick={() => onScreen(index)}>
                  {plural(n)}
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <StyleMemoryBox state={taste} />
    </div>
  );
}
