/**
 * Le démarrage, en deux pages comme la maquette (design/) : `/langage`, le
 * langage du projet et l'exemple pour une première visite, puis `/modeles`,
 * un modèle de départ ou un exemple blanc. Il s'ouvre au premier lancement et
 * avec « Nouveau ».
 */
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { codeTargetOf } from "../codegen";
import { blankDesign } from "../model/blank";
import type { TeamGuide } from "../model/targetCatalog";
import { findTarget, TARGETS } from "../model/targets";
import { TEMPLATES } from "../model/templates";
import { DEVICES, type Design, type DeviceId, type Screen } from "../model/types";
import { ScreenView } from "../render/Renderer";
import { Brand } from "./Brand";
import { FirstExample } from "./FirstExample";
import { ModelArt } from "./ModelArt";

const BLANK = "blank";

interface Choice {
  id: string;
  name: string;
  description: string;
  design: Design;
}

function choices(device: DeviceId): Choice[] {
  return [
    { id: BLANK, name: "Exemple blanc", description: "Un écran vide, à remplir à la main ou avec l'IA.", design: blankDesign("Nouveau design", device) },
    ...TEMPLATES.map((t) => ({ id: t.id, name: t.name, description: t.description, design: t.make(device) })),
  ];
}

/** Pastille de chaque techno : ses initiales et sa couleur. */
const TILES: Record<string, { short: string; tone: string }> = {
  "react-native": { short: "TS", tone: "violet" },
  flutter: { short: "D", tone: "blue" },
  "jetpack-compose": { short: "K", tone: "green" },
  swiftui: { short: "S", tone: "pink" },
  "kotlin-multiplatform": { short: "KM", tone: "green" },
  "dotnet-maui": { short: "C#", tone: "violet" },
  ionic: { short: "JS", tone: "blue" },
};

/** Un écran en réduction, seulement à regarder. */
export const Thumb = memo(function Thumb({ design, screen, width, height }: { design: Design; screen: Screen; width: number; height?: number }) {
  const d = DEVICES[screen.device];
  const scale = width / d.width;
  return (
    <span className="start-thumb" aria-hidden="true" style={{ width, height: height ?? Math.round(d.height * scale) }}>
      <span className="start-thumb-screen" style={{ width: d.width, height: d.height, transform: `scale(${scale})` }}>
        <ScreenView root={screen.root} tokens={design.tokens} theme="light" />
      </span>
    </span>
  );
});

/** Les téléphones de l'accueil : de vrais écrans de modèles, pas des images. */
const SHOWN = ["food", "ecommerce", "travel"].flatMap((id) => {
  const design = TEMPLATES.find((t) => t.id === id)?.make("iphone-15");
  return design ? [{ design, screen: design.screens[0] }] : [];
});

export type StartStep = "language" | "model";

export function StartPage({
  step,
  target,
  onStep,
  current,
  unsaved,
  into,
  signedIn,
  canOpenFile,
  onStart,
  onBack,
  onFile,
  onExport,
  onOpenCloud,
  onGuide,
  teamGuides,
  onCatalog,
}: {
  step: StartStep;
  /** `undefined` : pas encore choisi ; `null` : « pas encore décidé ». */
  target: string | null | undefined;
  onStep: (step: StartStep, target: string | null | undefined) => void;
  /** Design ouvert, si on vient de « Nouveau » ; absent au premier lancement. */
  current?: Design;
  /** Le design ouvert n'est pas enregistré en ligne : le remplacer le perd. */
  unsaved: boolean;
  /** Projet en ligne encore vide où le design sera rangé. */
  into?: string;
  signedIn: boolean;
  canOpenFile: boolean;
  onStart: (design: Design) => void;
  onBack: () => void;
  onFile: (file: File) => void;
  onExport: () => void;
  onOpenCloud: () => void;
  /** Ouvre le scénario guidé. */
  onGuide: () => void;
  /** Technos ajoutées par les équipes de la personne. */
  teamGuides: TeamGuide[];
  onCatalog: () => void;
}) {
  const [picked, setPicked] = useState(BLANK);
  const [name, setName] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => heading.current?.focus(), [step]);

  const device = findTarget(target ?? undefined)?.device ?? "iphone-15";
  const list = useMemo(() => choices(device), [device]);
  const choice = list.find((c) => c.id === picked)!;
  const project = name ?? into ?? choice.design.project;
  // Une techno par id, même si deux équipes l'ont ajoutée.
  const teams = teamGuides.filter((g, i) => teamGuides.findIndex((x) => x.stored.target === g.stored.target) === i);
  // Techno venue d'un design existant, absente de la liste : on la garde.
  const other = current?.target && !findTarget(current.target) && !teams.some((g) => g.stored.target === current.target) ? current.target : null;
  const ready = target !== undefined && project.trim() !== "";

  const start = () => {
    if (!ready) return;
    onStart({ ...choice.design, project: project.trim(), ...(target ? { target } : {}) });
  };

  const language = (id: string | null, title: string, detail: string, note: string) => {
    const tile = TILES[id ?? ""] ?? { short: "?", tone: "gray" };
    return (
      <button
        key={id ?? "none"}
        type="button"
        className={`start-language${id === null ? " easy" : ""}${target === id ? " picked" : ""}`}
        aria-pressed={target === id}
        onClick={() => onStep("model", id)}
      >
        <span className={`start-tile ${tile.tone}`} aria-hidden="true">
          {tile.short}
        </span>
        <span className="start-language-text">
          <strong>{title}</strong>
          <span className="muted">{detail}</span>
          <span className={`start-note ${tile.tone}`}>{note}</span>
        </span>
      </button>
    );
  };
  const chosen = findTarget(target ?? undefined)?.name ?? teams.find((g) => g.stored.target === target)?.stored.profile.name ?? target;

  return (
    <div className="start">
      <header className="topbar">
        <Brand />
        {step === "model" ? (
          <button type="button" className="target-chip" onClick={() => onStep("language", target)} title="Changer de langage">
            {chosen ?? "Langage pas encore décidé"}
          </button>
        ) : null}
        <div className="cloud">
          {current ? (
            <button type="button" onClick={onBack}>
              Revenir à « {current.project} »
            </button>
          ) : null}
          <button type="button" onClick={onGuide}>
            Scénario guidé
          </button>
          <button type="button" onClick={() => file.current?.click()} disabled={!canOpenFile}>
            Ouvrir un fichier…
          </button>
          <input
            ref={file}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) onFile(f);
            }}
          />
          <button type="button" className="ink" onClick={onOpenCloud}>
            {signedIn ? "Projets en ligne" : "Se connecter"}
          </button>
        </div>
      </header>

      {step === "language" ? (
        <main className="start-main start-first">
          <section className="start-hero">
            <div>
              <Steps at={1} />
              <h1 ref={heading} tabIndex={-1}>
                Créez votre application mobile
              </h1>
              <p className="start-lead">Dessinez vos écrans, touchez-les pour les essayer. WordMobile écrit le vrai code en même temps.</p>
              <ol className="start-how">
                <li>Choisissez un modèle</li>
                <li>Changez les textes, les couleurs et les pages</li>
                <li>Essayez, puis récupérez votre application</li>
              </ol>
            </div>
            <div className="start-phones" aria-hidden="true">
              {SHOWN.map(({ design, screen }) => (
                <Thumb key={screen.id} design={design} screen={screen} width={168} />
              ))}
            </div>
          </section>
          <h2 className="start-question">Quel langage pour votre application ?</h2>
          <div className="start-languages">
            {language(null, "Je ne sais pas", "Choisissez pour moi", "Conseillé pour commencer")}
            {TARGETS.map((t) => language(t.id, t.language, t.name, `${t.platforms} · ${codeTargetOf(t.id) ? "code complet" : "guide"}`))}
            {teams.map((g) => language(g.stored.target, g.stored.profile.language, g.stored.profile.name, `Guide de ${g.org.name}`))}
            {other ? language(other, other, "Techno du design ouvert", "Gardée telle quelle") : null}
          </div>
          <p className="muted small start-legend">
            « Code complet » : WordMobile écrit toute l'application. « Guide » : il prépare les écrans et les consignes, et Claude Code écrit le code.
          </p>
          <button type="button" className="link start-catalog" onClick={onCatalog}>
            Voir le guide de chaque techno, ou en ajouter une
          </button>
          <FirstVisit onGuide={onGuide} />
        </main>
      ) : (
      <div className="start-body">
        <main className="start-main">
          <Steps at={2} />
          <h1 ref={heading} tabIndex={-1}>
            Choisissez votre point de départ
          </h1>
          <p className="start-lead">{TEMPLATES.length} modèles complets, à vous : changez les textes, les couleurs et les écrans.</p>
          <fieldset>
            <legend className="sr-only">Le point de départ</legend>
            <div className="start-models">
              {list.map((c) => (
                <label key={c.id} className={`start-model${picked === c.id ? " picked" : ""}`} data-template={c.id}>
                  <input type="radio" name="modele" checked={picked === c.id} onChange={() => setPicked(c.id)} />
                  <ModelArt id={c.id} />
                  <strong>{c.name}</strong>
                  <span className="muted small">{c.description}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <button type="button" onClick={() => onStep("language", target)}>
            ← Langage
          </button>
        </main>

        <aside className="start-side" aria-label="Votre choix">
          <div className="start-preview">
            <h2>{choice.name}</h2>
            <p className="muted">
              {choice.design.screens.length > 1 ? `${choice.design.screens.length} écrans déjà reliés entre eux.` : choice.description}
            </p>
            <ul>
              {choice.design.screens.map((s) => (
                <li key={s.id}>
                  <Thumb design={choice.design} screen={s} width={148} />
                  <span className="small">{s.name}</span>
                </li>
              ))}
            </ul>
          </div>
          <form
            className="start-go"
            onSubmit={(e) => {
              e.preventDefault();
              start();
            }}
          >
            <label className="field">
              <span className="field-label">Nom du projet</span>
              <input type="text" value={project} maxLength={200} onChange={(e) => setName(e.target.value)} />
            </label>
            {current && unsaved ? (
              <p className="notice small">
                « {current.project} » n'est pas enregistré en ligne et sera remplacé.{" "}
                <button type="button" className="link" onClick={onExport}>
                  L'exporter d'abord
                </button>
              </p>
            ) : null}
            <button type="submit" className="primary" disabled={!ready}>
              {current && unsaved ? "Remplacer et commencer" : "Commencer"}
            </button>
          </form>
        </aside>
      </div>
      )}
    </div>
  );
}

/** L'exemple pour qui découvre : le même écran avant, après, puis le message pour Claude Code. */
function FirstVisit({ onGuide }: { onGuide: () => void }) {
  return (
    <section className="start-visit" aria-labelledby="visite">
      <div className="start-visit-head">
        <div>
          <h2 id="visite">Première visite ?</h2>
          <p>Suivez la création d'une boutique, du modèle au panier.</p>
        </div>
        <button type="button" className="primary" onClick={onGuide}>
          Découvrir le scénario
        </button>
      </div>
      <FirstExample />
    </section>
  );
}

function Steps({ at }: { at: number }) {
  return (
    <ol className="start-steps" aria-label="Étapes">
      {["Langage", "Modèle", "Studio"].map((s, i) => (
        <li key={s} aria-current={i + 1 === at ? "step" : undefined}>
          <span>0{i + 1}</span> {s}
        </li>
      ))}
    </ol>
  );
}
