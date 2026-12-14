/**
 * Panneau « Projet » (étape 6) : ce que Claude Code a envoyé du vrai projet
 * (techno, thème, composants maison), et le bouton pour reprendre son thème
 * dans le design.
 *
 * Le profil vient du projet d'une personne : il est affiché comme du texte,
 * jamais interprété. Aucune couleur du profil n'est injectée dans du CSS
 * sans être une couleur hexadécimale vérifiée par le serveur.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { explain, type ApiClient } from "../api/client";
import { adoptProjectTheme, componentsByElement, type StoredProjectProfile, type ThemeChange } from "../model/project";
import type { Design } from "../model/types";
import type { CloudLink } from "./CloudPanel";

const HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

type State =
  | { kind: "loading" }
  | { kind: "none" }
  | { kind: "ready"; stored: StoredProjectProfile }
  | { kind: "error"; text: string };

export function ProjectPanel({
  api,
  active,
  signedIn,
  link,
  design,
  onAdopt,
  onUndo,
  onOpenCloud,
}: {
  api: ApiClient;
  /** Panneau affiché : le profil n'est lu qu'à ce moment-là. */
  active: boolean;
  signedIn: boolean;
  link: CloudLink | null;
  design: Design;
  onAdopt: (stored: StoredProjectProfile) => ThemeChange[];
  onUndo: () => boolean;
  onOpenCloud: () => void;
}) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [adopted, setAdopted] = useState<ThemeChange[] | null>(null);
  const [reload, setReload] = useState(0);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const projectId = link?.projectId;
  useEffect(() => {
    if (!active || !signedIn || !projectId) return;
    setState({ kind: "loading" });
    api
      .getProjectProfile(projectId)
      .then((stored) => alive.current && setState(stored ? { kind: "ready", stored } : { kind: "none" }))
      .catch((e) => alive.current && setState({ kind: "error", text: explain(e) }));
  }, [api, active, signedIn, projectId, reload]);

  const preview = useMemo(
    () => (state.kind === "ready" ? adoptProjectTheme(design.tokens, state.stored.profile.theme.tokens).changes : []),
    [state, design.tokens],
  );

  if (!signedIn || !link) {
    return (
      <div className="project-panel">
        <p className="notice">Le profil du vrai projet est lié à un projet en ligne : connectez-vous puis ouvrez ou créez un projet.</p>
        <button type="button" onClick={onOpenCloud}>
          Ouvrir un projet en ligne
        </button>
      </div>
    );
  }
  if (state.kind === "loading") return <p className="notice">Lecture du profil du projet…</p>;
  if (state.kind === "error") {
    return (
      <div className="project-panel">
        <p className="error" role="alert">{state.text}</p>
        <button type="button" onClick={() => setReload((n) => n + 1)}>Réessayer</button>
      </div>
    );
  }
  if (state.kind === "none") {
    return (
      <div className="project-panel">
        <p className="notice">Aucun profil reçu pour « {link.projectName} ».</p>
        <p className="small">
          Dans votre vrai projet, demandez à Claude Code : <q>Envoie le thème et les composants de ce projet à WordMobile</q>. Il lira votre thème et vos composants maison, puis les enverra avec l'outil <code>push_project_profile</code> (voir docs/22).
        </p>
        <button type="button" onClick={() => setReload((n) => n + 1)}>Vérifier à nouveau</button>
      </div>
    );
  }

  const { stored } = state;
  const p = stored.profile;
  const byElement = componentsByElement(p);
  const colors = Object.entries(p.theme.tokens?.color ?? {}).filter(([, v]) => HEX.test(v));

  return (
    <div className="project-panel">
      <header className="inspector-head">
        <strong>{p.name}</strong>
        <span className="term" title={stored.target_supported ? "Techno prise en charge" : "Techno sans profil de cible dans WordMobile"}>
          {stored.target}
          {stored.target_supported ? "" : " (non prise en charge)"}
        </span>
      </header>
      <p className="muted small">
        Envoyé par Claude Code le {new Date(stored.updated_at).toLocaleString("fr-FR")} (version {stored.revision}). Reconnu par : {p.detected_from.join(", ")}.
      </p>

      <h3 className="field-label">Thème du projet</h3>
      {p.theme.files.length ? <p className="small">Fichiers : {p.theme.files.map((f) => <code key={f}>{f} </code>)}</p> : null}
      {colors.length ? (
        <ul className="project-colors" aria-label="Couleurs du projet">
          {colors.map(([name, value]) => (
            <li key={name} title={`${name} = ${value}`}>
              <span className="swatch" style={{ background: value }} />
              {name}
            </li>
          ))}
        </ul>
      ) : null}

      {preview.length ? (
        <>
          <p className="small">
            Reprendre ce thème change {preview.length} token{preview.length > 1 ? "s" : ""} du design :
          </p>
          <ul className="project-changes small">
            {preview.slice(0, 12).map((c) => (
              <li key={c.token}>
                <code>{c.token}</code> {c.from === undefined ? "(nouveau)" : c.from} → {c.to}
              </li>
            ))}
            {preview.length > 12 ? <li>… et {preview.length - 12} autres</li> : null}
          </ul>
          <button
            type="button"
            className="primary"
            onClick={() => {
              setAdopted(onAdopt(stored));
            }}
          >
            Reprendre le thème du projet
          </button>
        </>
      ) : (
        <p className="notice small" role="status">Le design utilise déjà le thème du projet.</p>
      )}
      {adopted ? (
        <div className="row-fields" role="status">
          <span className="small">Thème repris ({adopted.length} changement{adopted.length > 1 ? "s" : ""}).</span>
          <button
            type="button"
            className="danger"
            onClick={() => {
              if (onUndo()) setAdopted(null);
            }}
          >
            Annuler
          </button>
        </div>
      ) : null}

      <h3 className="field-label">Composants maison</h3>
      {byElement.size ? (
        <ul className="project-components">
          {[...byElement.entries()].map(([element, list]) => (
            <li key={element}>
              <span className="term">{element}</span>
              {list.map((c) => (
                <div key={c.name} className="small">
                  <code>{c.name}</code> <span className="muted">{c.file}</span>
                  {c.description ? <div className="muted">{c.description}</div> : null}
                </div>
              ))}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">Aucun composant déclaré : Claude Code suivra le profil de la techno.</p>
      )}
      <p className="muted small">Claude Code utilisera ces composants quand il appliquera un écran (get_screen).</p>
    </div>
  );
}
