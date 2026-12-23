/**
 * Page de démarrage : le langage du projet, puis un modèle de départ ou un
 * exemple blanc. Elle s'ouvre au premier lancement et avec « Nouveau ».
 */
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { blankDesign } from "../model/blank";
import { findTarget, TARGETS } from "../model/targets";
import { TEMPLATES } from "../model/templates";
import { DEVICES, type Design, type DeviceId, type Screen } from "../model/types";
import { ScreenView } from "../render/Renderer";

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

/** Un écran en réduction, seulement à regarder. */
const Thumb = memo(function Thumb({ design, screen, width, height }: { design: Design; screen: Screen; width: number; height?: number }) {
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

export function StartPage({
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
}: {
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
}) {
  // `undefined` : pas encore choisi ; `null` : « pas encore décidé ».
  const [target, setTarget] = useState<string | null | undefined>(current?.target);
  const [picked, setPicked] = useState(BLANK);
  const [name, setName] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => heading.current?.focus(), []);

  const device = findTarget(target ?? undefined)?.device ?? "iphone-15";
  const list = useMemo(() => choices(device), [device]);
  const choice = list.find((c) => c.id === picked)!;
  const project = name ?? into ?? choice.design.project;
  // Techno venue d'un design existant, absente de la liste : on la garde.
  const other = current?.target && !findTarget(current.target) ? current.target : null;
  const ready = target !== undefined && project.trim() !== "";

  const start = () => {
    if (!ready) return;
    onStart({ ...choice.design, project: project.trim(), ...(target ? { target } : {}) });
  };

  const language = (id: string | null, title: string, detail: string) => (
    <label key={id ?? "none"} className={`start-language${target === id ? " picked" : ""}`}>
      <input type="radio" name="langage" checked={target === id} onChange={() => setTarget(id)} />
      <strong>{title}</strong>
      <span className="muted small">{detail}</span>
    </label>
  );

  return (
    <div className="start">
      <header className="topbar">
        <span className="brand">WordMobile</span>
        <div className="cloud">
          {current ? (
            <button type="button" onClick={onBack}>
              Revenir à « {current.project} »
            </button>
          ) : null}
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
          <button type="button" onClick={onOpenCloud}>
            {signedIn ? "Projets en ligne" : "Se connecter"}
          </button>
        </div>
      </header>

      <div className="start-body">
        <main className="start-main">
          <h1 ref={heading} tabIndex={-1}>
            Commencer un projet
          </h1>

          <fieldset>
            <legend>1. Le langage de votre projet</legend>
            <p className="muted">Claude Code s'en sert pour écrire vos écrans dans la bonne techno.</p>
            <div className="start-languages">
              {TARGETS.map((t) => language(t.id, t.name, t.guide ? `${t.language}. Guide complet` : t.language))}
              {other ? language(other, other, "Techno du design ouvert") : null}
              {language(null, "Pas encore décidé", "À choisir plus tard, onglet Projet")}
            </div>
          </fieldset>

          <fieldset>
            <legend>2. Le point de départ</legend>
            <p className="muted">Un modèle est un exemple complet, à vous : changez les textes, les couleurs et les écrans.</p>
            <div className="start-models">
              {list.map((c) => (
                <label key={c.id} className={`start-model${picked === c.id ? " picked" : ""}`} data-template={c.id}>
                  <input type="radio" name="modele" checked={picked === c.id} onChange={() => setPicked(c.id)} />
                  <Thumb design={c.design} screen={c.design.screens[0]} width={162} height={200} />
                  <strong>{c.name}</strong>
                  <span className="muted small">{c.description}</span>
                </label>
              ))}
            </div>
          </fieldset>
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
            {target === undefined ? <p className="muted small">Choisissez d'abord un langage.</p> : null}
            <button type="submit" className="primary" disabled={!ready}>
              {current && unsaved ? "Remplacer et commencer" : "Commencer"}
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
}
