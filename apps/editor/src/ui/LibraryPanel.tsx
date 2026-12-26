/** La bibliothèque du studio (docs/55) : animations, styles, et demandes à copier. */
import { useState } from "react";
import { applyPageRecipe, applyRecipe, ASKS, askText, foundText, PAGE_RECIPES, RECIPES, suits, type PageRecipe } from "../model/library";
import { applyPreset, PRESETS } from "../model/presets";
import type { Design, Element } from "../model/types";
import { UiIcon } from "./Brand";
import { Thumb } from "./StartPage";
import { shownName } from "./zone";

const SHELVES = [
  { id: "motion", label: "Animer" },
  { id: "style", label: "Styles" },
  { id: "ask", label: "Demandes" },
] as const;

/** Des sites d'idées, à ouvrir ailleurs : WordMobile n'en reprend rien. */
const SITES = [
  { name: "UI UX Pro Max", href: "https://uupm.cc/#styles" },
  { name: "Motionsites", href: "https://motionsites.ai/" },
  { name: "Prompt Motion", href: "https://prompt-motion.com/" },
];

export function LibraryPanel({ design, screen, selected, project, onApply }: {
  design: Design;
  /** Numéro de l'écran ouvert. */
  screen: number;
  selected: Element | null;
  /** Nom du projet en ligne, sinon celui du design. */
  project: string;
  onApply: (design: Design, said: string) => void;
}) {
  const [shelf, setShelf] = useState<(typeof SHELVES)[number]["id"]>("motion");
  const [everywhere, setEverywhere] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [found, setFound] = useState("");
  const page = design.screens[screen];

  const animate = (r: PageRecipe) => onApply(applyPageRecipe(design, r, everywhere ? undefined : screen), `« ${r.name} » : ${everywhere ? "toute l'application" : `page « ${page.name} »`}.`);
  const copy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
    } catch {
      setCopied("non");
    }
  };

  return (
    <div className="library">
      <div className="library-shelves" role="tablist" aria-label="Bibliothèque">
        {SHELVES.map((s) => (
          <button key={s.id} type="button" role="tab" aria-selected={shelf === s.id} onClick={() => setShelf(s.id)}>
            {s.label}
          </button>
        ))}
      </div>

      {shelf === "motion" ? (
        <>
          <h3>Animer une page</h3>
          <div className="library-scope" role="group" aria-label="Où l'appliquer">
            <button type="button" aria-pressed={!everywhere} onClick={() => setEverywhere(false)}>
              Cette page
            </button>
            <button type="button" aria-pressed={everywhere} onClick={() => setEverywhere(true)}>
              Toutes
            </button>
          </div>
          <ul className="library-grid">
            {PAGE_RECIPES.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => animate(r)}>
                  <span className="demo" aria-hidden="true">
                    {[0, 1, 2].map((i) => (
                      <i key={i} className={r.effects.length ? `demo-${r.effects[i % r.effects.length]} demo-at-${i}` : undefined} />
                    ))}
                  </span>
                  <strong>{r.name}</strong>
                  <span>{r.detail}</span>
                </button>
              </li>
            ))}
          </ul>
          <h3>Animer un élément</h3>
          <p className="muted small">{selected ? `Pour ${shownName(selected)}.` : "Touchez d'abord un élément sur le téléphone."}</p>
          <ul className="library-grid">
            {RECIPES.map((r) => {
              const effect = r.loop?.[0] ?? (r.press ? "press" : r.enter![0]);
              return (
                <li key={r.id}>
                  <button type="button" disabled={!selected || !suits(r, selected)} onClick={() => selected && onApply(applyRecipe(design, screen, selected.id, r), `« ${r.name} » : ${shownName(selected)}.`)}>
                    <span className="demo" aria-hidden="true">
                      {effect === "countUp" ? <b className="demo-count" /> : r.cascade ? [0, 1, 2].map((i) => <i key={i} className={`demo-${effect} demo-at-${i}`} />) : <i className={`big demo-${effect}`} />}
                    </span>
                    <strong>{r.name}</strong>
                    <span>{r.detail}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}

      {shelf === "style" ? (
        <>
          <h3>Changer de style</h3>
          <p className="muted small">Votre page « {page.name} » dans chaque style. Vos textes et vos pages ne changent pas.</p>
          <ul className="library-styles">
            {PRESETS.map((p) => {
              const tokens = applyPreset(design.tokens, p);
              return (
                <li key={p.id}>
                  <button type="button" title={p.direction} onClick={() => onApply({ ...design, tokens }, `Style « ${p.name} » : toute l'application.`)}>
                    <Thumb design={{ ...design, tokens }} screen={page} width={78} height={126} />
                    <strong>{p.name}</strong>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}

      {shelf === "ask" ? (
        <>
          <h3>À dire à Claude ou ChatGPT</h3>
          <p className="muted small">Copiez, puis collez dans Claude ou ChatGPT relié à WordMobile. Changez les mots comme vous voulez.</p>
          {(["Animer", "Embellir", "Ajouter"] as const).map((group) => (
            <section key={group}>
              <h4>{group}</h4>
              {ASKS.filter((a) => a.group === group).map((a) => (
                <details key={a.id} className="library-ask">
                  <summary>{a.title}</summary>
                  <p>{a.text}</p>
                  <button type="button" onClick={() => void copy(a.id, askText(a, project, page.name))}>
                    <UiIcon name="copy" size={16} /> {copied === a.id ? "Copié ✓" : "Copier la demande"}
                  </button>
                </details>
              ))}
            </section>
          ))}
          <p role="status" className="small">
            {copied === "non" ? "La copie n'a pas marché : sélectionnez le texte, puis copiez-le." : ""}
          </p>
          <h4>Trouver d'autres idées</h4>
          <p className="muted small">Ces sites montrent des styles et des animations. Collez ici une demande que vous avez le droit d'utiliser : WordMobile la prépare pour votre application.</p>
          <ul className="library-sites">
            {SITES.map((s) => (
              <li key={s.href}>
                <a href={s.href} target="_blank" rel="noreferrer">
                  {s.name}
                </a>
              </li>
            ))}
          </ul>
          <label className="field">
            <span className="field-label">Demande trouvée ailleurs</span>
            <textarea rows={4} maxLength={20000} value={found} onChange={(e) => setFound(e.target.value)} />
          </label>
          <button type="button" disabled={!found.trim()} onClick={() => void copy("ailleurs", foundText(found, project, page.name))}>
            <UiIcon name="copy" size={16} /> {copied === "ailleurs" ? "Copié ✓" : "Copier pour Claude ou ChatGPT"}
          </button>
        </>
      ) : null}
    </div>
  );
}
