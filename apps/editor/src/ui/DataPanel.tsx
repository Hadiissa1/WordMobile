/**
 * Outil « Données » (étape 19) : à droite, les exemples du projet et ce que
 * chaque élément en montre ([`DataPanel`]) ; au centre, l'écran rempli tel
 * quel, avec les textes les plus longs et avec des valeurs absentes ([`DataView`]).
 *
 * Les valeurs viennent du projet d'une personne : affichées comme du texte,
 * et aucune image n'est chargée.
 */
import { useMemo, useRef, useState } from "react";
import type { Finding, Fix } from "../check/rules";
import { collectionAt, countBinds, fillScreen, isMissing, labelOf, linkScreen, personalFields, readSamples, trickySamples, unlinkAll, type SampleCollection, type SampleData, type SampleView } from "../model/samples";
import type { Theme } from "../model/tokens";
import { findById, updateElement } from "../model/tree";
import { DEVICES, isContainer, type Design, type Element, type Screen, type Tokens } from "../model/types";
import { ScreenView } from "../render/Renderer";
import { FindingItem } from "./CheckPanel";
import { Select, TextInput } from "./fields";
import { useRowScale } from "./useRowScale";
import type { SampleCheck, SamplesState } from "./useSamples";

const TITLES: Record<SampleView, string> = { real: "Telles quelles", long: "Les plus longues", missing: "Valeurs manquantes" };
const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

export function DataView({ check, data, screen, tokens, theme, selected, onSelect }: { check: SampleCheck; data: SampleData; screen: Screen; tokens: Tokens; theme: Theme; selected: string | null; onSelect: (id: string | null) => void }) {
  const { views, findings } = check;
  const size = DEVICES[screen.device] ?? DEVICES["iphone-15"];
  const { box, scale } = useRowScale(size.width * views.length, size.height, views.length);
  const filled = useMemo(() => views.map((view) => ({ view, ...fillScreen(screen.root, data, view) })), [views, screen, data]);
  return (
    <div className="canvas check data-view" ref={box} onClick={() => onSelect(null)}>
      {filled.map(({ view, root, missing }) => (
        <figure key={view} data-sample={view}>
          <div className="check-frame" style={{ width: size.width * scale, height: size.height * scale }}>
            <div style={{ width: size.width, height: size.height, transform: `scale(${scale})`, transformOrigin: "top left" }}>
              <ScreenView root={root} tokens={tokens} theme={theme} flagged={new Set(findings?.get(view)?.flatMap((f) => f.ids))} marks={new Map(missing.map((id) => [id, "removed"]))} selected={selected} onSelect={onSelect} />
            </div>
          </div>
          <figcaption>
            {TITLES[view]}
            <span className="small muted">{missing.length ? plural(missing.length, "valeur absente", "valeurs absentes") : " "}</span>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

/** « 3 à 84 caractères, absent 2 fois sur 12 ». */
function measure(c: SampleCollection, name: string): string {
  const lengths = c.items.flatMap((i) => (isMissing(i[name]) ? [] : [[...i[name]!].length]));
  const text = c.fields.some((f) => f.name === name && f.kind === "text");
  const [min, max] = [Math.min(...lengths), Math.max(...lengths)];
  const holes = c.items.length - lengths.length;
  return [text && lengths.length ? (min === max ? plural(max, "caractère", "caractères") : `${min} à ${max} caractères`) : "", holes ? `absent ${holes} fois sur ${c.items.length}` : ""].filter(Boolean).join(", ") || "toujours là";
}

function Collections({ data }: { data: SampleData }) {
  return (
    <ul className="data-list" aria-label="Données disponibles">
      {data.collections.map((c) => (
        <li key={c.name}>
          <details>
            <summary>
              <strong>{labelOf(c)}</strong> <span className="muted small">{plural(c.items.length, "exemple", "exemples")}</span>
            </summary>
            {c.source ? <p className="muted small">Dans le projet : {c.source}</p> : null}
            <ul className="small">
              {c.fields.map((f) => (
                <li key={f.name}>
                  <code>{f.name}</code> {f.kind === "image" ? "(image) " : ""}
                  <span className="muted">{measure(c, f.name)}</span>
                </li>
              ))}
            </ul>
          </details>
        </li>
      ))}
    </ul>
  );
}

/** Ouvrir un fichier, coller une liste, ou essayer avec des exemples inventés. */
function OpenSamples({ onOpen }: { onOpen: (d: SampleData) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const read = (content: string, name?: string) => {
    const r = readSamples(content, name);
    setError(r.ok ? null : r.reason);
    if (r.ok) {
      setText("");
      onOpen(r.data);
    }
  };
  return (
    <>
      <div className="row-fields">
        <button type="button" onClick={() => file.current?.click()}>
          Ouvrir un fichier…
        </button>
        <button type="button" onClick={() => onOpen(trickySamples())} title="Noms très longs, prix énormes, images absentes : pour essayer sans fichier">
          Exemples inventés
        </button>
      </div>
      <input
        ref={file}
        type="file"
        accept=".json,.csv,.tsv,.txt,application/json,text/csv"
        aria-label="Fichier de données"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          if (f.size > 5_000_000) return setError("Ce fichier est trop gros (5 Mo au plus) : gardez quelques dizaines d'exemples.");
          void f.text().then((t) => read(t, f.name), () => setError("Ce fichier n'a pas pu être lu."));
        }}
      />
      <TextInput label="Ou coller une liste (JSON ou CSV)" multiline value={text} onChange={setText} />
      {text.trim() ? (
        <button type="button" onClick={() => read(text)}>
          Utiliser cette liste
        </button>
      ) : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}

/** Ce que montre l'élément choisi, à la main. */
function BindFields({ root, el, data, onChange }: { root: Element; el: Element; data: SampleData; onChange: (root: Element) => void }) {
  const set = (bind: unknown) => onChange(updateElement(root, el.id, { bind }));
  const head = (
    <h4>
      Élément <code>{el.id}</code>
    </h4>
  );
  if (isContainer(el)) {
    const names = new Set([...data.collections.map((c) => c.name), ...(el.bind ? [el.bind.collection] : [])]);
    const title = (name: string) => {
      const c = data.collections.find((x) => x.name === name);
      return c ? labelOf(c) : `${name} (absent)`;
    };
    return (
      <>
        {head}
        <Select
          label="Données montrées"
          value={el.bind ? `${el.bind.each ? "each" : "one"} ${el.bind.collection}` : ""}
          options={[{ value: "", label: "aucune" }, ...[...names].flatMap((n) => [{ value: `each ${n}`, label: `${title(n)} : un exemple par enfant` }, { value: `one ${n}`, label: `${title(n)} : un seul exemple` }])]}
          onChange={(v) => {
            const [how, collection] = v.split(" ");
            set(v ? { collection, ...(how === "each" ? { each: true } : {}) } : undefined);
          }}
        />
      </>
    );
  }
  if (el.type !== "text" && el.type !== "image") return null;
  const collection = collectionAt(root, el.id);
  if (!collection) {
    return (
      <>
        {head}
        <p className="muted small">Reliez d'abord la carte ou la liste qui l'entoure : choisissez-la, puis ses données.</p>
      </>
    );
  }
  const fields = data.collections.find((c) => c.name === collection)?.fields.filter((f) => f.kind === el.type || el.bind?.field === f.name) ?? [];
  const names = new Set([...fields.map((f) => f.name), ...(el.bind ? [el.bind.field] : [])]);
  return (
    <>
      {head}
      <Select label="Champ montré" value={el.bind?.field ?? ""} options={[{ value: "", label: el.type === "text" ? "aucun : texte du design" : "aucun : image du design" }, ...[...names].map((n) => ({ value: n, label: n }))]} onChange={(v) => set(v ? { field: v } : undefined)} />
    </>
  );
}

export function DataPanel({ state, check, design, screen, selected, online, projectName, inPreview, onPreview, onDesign, onRoot, onPick, onFix, onEdit }: {
  state: SamplesState;
  check: SampleCheck;
  design: Design;
  screen: Screen;
  selected: string | null;
  /** Connecté, avec un projet en ligne ouvert. */
  online: boolean;
  projectName?: string;
  inPreview: boolean;
  onPreview: (on: boolean) => void;
  onDesign: (d: Design) => void;
  onRoot: (root: Element) => void;
  onPick: (f: Finding) => void;
  onFix: (fix: Fix) => void;
  onEdit: (f: Finding) => void;
}) {
  const { data, local, stored, busy, error } = state;
  const [chosen, setChosen] = useState("");
  const [told, setTold] = useState<string | null>(null);
  const collection = data?.collections.find((c) => c.name === chosen) ?? data?.collections[0];
  const el = selected ? findById(screen.root, selected) : null;
  const linked = countBinds(screen.root);
  const personal = useMemo(() => (local ? personalFields(local) : []), [local]);
  const found = new Map([...(check.findings ?? [])].flatMap(([view, list]) => list.map((f) => [`${f.key}`, { f, view }] as const)));

  const link = (everywhere: boolean) => {
    if (!collection) return;
    let count = 0;
    const screens = design.screens.map((s) => {
      if (!everywhere && s !== screen) return s;
      const r = linkScreen(s.root, collection);
      count += r.count;
      return r.count ? { ...s, root: r.root } : s;
    });
    if (count) onDesign({ ...design, screens });
    setTold(count ? `${plural(count, "élément relié", "éléments reliés")}. Annuler avec Ctrl+Z.` : "Rien de plus à relier tout seul : choisissez une carte ou une liste sur le téléphone, puis ses données.");
  };

  return (
    <div className="flow-panel data-panel">
      <header className="inspector-head">
        <strong>Données</strong>
        <span className="term">vrais contenus, cas limites</span>
      </header>

      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {data ? (
        <>
          <Collections data={data} />
          <p className="muted small">
            {local ? "Ouvertes ici : elles restent dans ce navigateur." : `Enregistrées avec le projet le ${new Date(stored!.updated_at).toLocaleString("fr-FR")}. Toute l'équipe les voit.`}
          </p>
          {personal.length ? (
            <p className="notice small" role="alert">
              Des adresses e-mail dans {personal.join(", ")} : remplacez les données de vraies personnes avant de les enregistrer.
            </p>
          ) : null}
          <div className="row-fields">
            {local && online ? (
              <button type="button" disabled={busy} onClick={state.save} title={`Toute l'équipe de « ${projectName} » les verra${stored ? ". Remplace les données déjà enregistrées" : ""}`}>
                Enregistrer avec le projet
              </button>
            ) : null}
            <button type="button" disabled={busy} onClick={state.erase}>
              {local ? "Retirer" : "Effacer du projet"}
            </button>
          </div>

          <h4>Écran « {screen.name} »</h4>
          {data.collections.length > 1 ? <Select label="Données à relier" value={collection!.name} options={data.collections.map((c) => ({ value: c.name, label: labelOf(c) }))} onChange={setChosen} /> : null}
          <div className="row-fields">
            <button type="button" className={linked ? undefined : "primary"} onClick={() => link(false)} title="Trouve les cartes, les listes ou la fiche qui ressemblent à ces données">
              Relier cet écran
            </button>
            {design.screens.length > 1 ? (
              <button type="button" onClick={() => link(true)}>
                Relier tous les écrans
              </button>
            ) : null}
          </div>
          <p className="small" role="status">
            {told ?? (linked ? `${plural(linked, "élément relié", "éléments reliés")} sur cet écran.` : "Rien n'est encore relié sur cet écran.")}
          </p>
          {linked ? (
            <button type="button" className="link" onClick={() => {
              onRoot(unlinkAll(screen.root));
              setTold(null);
            }}>
              Tout délier sur cet écran
            </button>
          ) : null}
          {el ? <BindFields root={screen.root} el={el} data={data} onChange={onRoot} /> : null}

          {check.views.length ? (
            <>
              <h4>Ce que ces données cassent</h4>
              <p className="notice" role="status">
                {!check.findings ? "Vérification en cours…" : found.size ? `${plural(found.size, "problème", "problèmes")} que les textes du design cachaient.` : "Rien ne déborde, même avec les textes les plus longs."}
              </p>
              {found.size ? (
                <ul className="check-list">
                  {[...found.values()].map(({ f, view }) => (
                    <FindingItem key={f.key} f={{ ...f, text: `${TITLES[view]} : ${f.text}` }} picked={!!selected && f.ids.includes(selected)} onPick={() => onPick(f)} onFix={onFix} onEdit={() => onEdit(f)} />
                  ))}
                </ul>
              ) : null}
            </>
          ) : null}
          <label className="checkbox">
            <input type="checkbox" checked={inPreview} onChange={(e) => onPreview(e.target.checked)} />
            Les montrer aussi dans l'Aperçu
          </label>
          <details>
            <summary>Changer de données</summary>
            <OpenSamples onOpen={state.open} />
          </details>
        </>
      ) : (
        <>
          <p className="notice">{busy ? "Lecture des données…" : "Voyez vos écrans avec de vrais contenus : noms très longs, prix, images absentes."}</p>
          {online ? (
            <>
              <p className="small">
                Dans votre vrai projet, demandez à Claude Code : <q>Envoie des exemples de données de ce projet à WordMobile, avec les cas limites</q>.
              </p>
              <button type="button" disabled={busy} onClick={state.reload}>
                Vérifier à nouveau
              </button>
            </>
          ) : (
            <p className="small">Avec un projet en ligne, Claude Code peut les envoyer lui-même.</p>
          )}
          <OpenSamples onOpen={state.open} />
        </>
      )}
      <p className="muted small">Ces valeurs ne vont ni dans le design, ni dans l'export, ni à l'IA de WordMobile. Le design retient seulement quel champ va où.</p>
    </div>
  );
}
