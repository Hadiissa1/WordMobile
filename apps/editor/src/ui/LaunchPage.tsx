/** Mettre en ligne : une étape à la fois, avec les liens et les textes à copier. Voir docs/53-mise-en-ligne.md. */
import { useEffect, useRef, useState } from "react";
import { launchSteps, serverAddress } from "../model/launch";
import { databaseOf, hostingOf, type Services } from "../model/services";
import type { Design } from "../model/types";
import { Explain } from "./Explain";
import { Brand } from "./Brand";
import { GitHubSend } from "./GitHubSend";
import { ServicesField } from "./ServicesField";
import type { GitHubLink } from "./useGitHubLink";
import type { CodeState } from "./useCode";

interface Kept {
  done: string[];
  address: string;
}

/** Où la personne en est, gardé dans ce navigateur. Aucun secret ici. */
function useKept(project: string): [Kept, (next: Partial<Kept>) => void] {
  const key = `wordmobile.launch.${project}`;
  const [kept, setKept] = useState<Kept>(() => {
    try {
      const { done, address } = JSON.parse(localStorage.getItem(key) ?? "{}") as Partial<Kept>;
      return { done: Array.isArray(done) ? done.filter((d) => typeof d === "string") : [], address: serverAddress(typeof address === "string" ? address : "") ?? "" };
    } catch {
      return { done: [], address: "" };
    }
  });
  return [
    kept,
    (next) => {
      const all = { ...kept, ...next };
      setKept(all);
      try {
        localStorage.setItem(key, JSON.stringify(all));
      } catch {
        // Sans stockage, les étapes faites sont oubliées à la fermeture.
      }
    },
  ];
}

export function LaunchPage({ design, code, github, onServices, onClose }: { design: Design; code: CodeState; github: GitHubLink | null; onServices: (services: Services | undefined) => void; onClose: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const [kept, keep] = useKept(design.project);
  const [typed, setTyped] = useState(kept.address);
  const [copied, setCopied] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const { services } = design;
  const { project } = code;
  const steps = services && project ? launchSteps({ services, target: project.target, files: project.files, address: kept.address }) : [];
  const next = steps.find((s) => !kept.done.includes(s.id) && !s.optional) ?? steps.find((s) => !kept.done.includes(s.id));
  const open = chosen ?? next?.id;
  const needed = steps.filter((s) => !s.optional);
  const count = needed.filter((s) => kept.done.includes(s.id)).length;
  const ready = needed.length > 0 && count === needed.length;

  const finish = (id: string) => {
    const done = kept.done.includes(id) ? kept.done.filter((d) => d !== id) : [...kept.done, id];
    keep({ done });
    setChosen(null);
    setCopied(null);
  };
  const copy = (label: string, text: string) =>
    void (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject(new Error("presse-papiers absent"))).then(
      () => setCopied(label),
      () => setCopied("refus"),
    );
  const address = serverAddress(typed);

  return (
    <div className="page" role="region" aria-label="Mettre l'application en ligne">
      <header className="topbar">
        <Brand />
        <div className="cloud">
          <button type="button" onClick={onClose}>
            ← Retour à l'export
          </button>
        </div>
      </header>
      <main className="page-main">
        <h1 ref={heading} tabIndex={-1}>
          Mettre {design.project} en ligne
        </h1>
        <p className="page-lead">{services ? `${databaseOf(services.database).name} et ${hostingOf(services.hosting).name}. Une étape à la fois ; WordMobile retient où vous en êtes.` : "Une vraie application a besoin d'une base, pour ses articles et ses commandes, et d'un serveur."}</p>
        <Explain id="ligne" />
        <div className="page-card">
          {services ? null : (
            <section className="page-row">
              <div>
                <h2>Pour commencer sans payer</h2>
                <p>Supabase garde les données, Render fait tourner le serveur. Tout se règle dans un navigateur.</p>
              </div>
              <button type="button" className="primary" onClick={() => onServices({ database: "supabase", hosting: "render" })}>
                Choisir Supabase et Render
              </button>
            </section>
          )}
          <details open={!services || undefined}>
            <summary>{services ? "Changer de base ou d'hébergement" : "Choisir autre chose"}</summary>
            <ServicesField services={services} onChange={onServices} />
          </details>
          {services && !project ? <p className="notice">{code.unwritten ? `WordMobile n'écrit pas encore le code ${code.unwritten}. Choisissez une autre techno dans l'onglet Projet.` : "Le code arrive dès que le design est corrigé."}</p> : null}
          {steps.length ? (
            <p role="status" className="launch-count">
              {ready ? "Votre application est en ligne." : `${count} étape${count > 1 ? "s" : ""} faite${count > 1 ? "s" : ""} sur ${needed.length}`}
            </p>
          ) : null}
          <ol className="launch">
            {steps.map((step, i) => {
              const done = kept.done.includes(step.id);
              const shown = open === step.id;
              return (
                <li key={step.id} className={done ? "done" : undefined}>
                  <h2>
                    <button type="button" aria-expanded={shown} onClick={() => setChosen(shown ? "" : step.id)}>
                      <span className="launch-mark" aria-hidden>
                        {done ? "✓" : i + 1}
                      </span>
                      <span>
                        {step.title}
                        {step.optional ? <small> facultatif</small> : null}
                        {done ? <span className="sr-only"> (fait)</span> : null}
                      </span>
                    </button>
                  </h2>
                  {shown ? (
                    <div className="launch-body">
                      <ol>
                        {step.todo.map((t) => (
                          <li key={t}>{t}</li>
                        ))}
                      </ol>
                      {step.warning ? <p className="notice">{step.warning}</p> : null}
                      {step.id === "check" ? (
                        <label className="field">
                          <span className="field-label">Adresse du serveur</span>
                          <input
                            type="url"
                            value={typed}
                            placeholder="https://mon-application-api.onrender.com"
                            autoCapitalize="none"
                            spellCheck={false}
                            aria-invalid={!!typed && !address}
                            onChange={(e) => {
                              setTyped(e.target.value);
                              keep({ address: serverAddress(e.target.value) ?? "" });
                            }}
                          />
                          {typed && !address ? <span className="field-hint">Une adresse qui commence par https://, sans mot de passe.</span> : null}
                        </label>
                      ) : null}
                      <div className="launch-actions">
                        {step.copies?.map((c) => (
                          <button type="button" key={c.label} onClick={() => copy(c.label, c.text)}>
                            {copied === c.label ? "Copié ✓" : c.label}
                          </button>
                        ))}
                        {step.links?.map((l) => (
                          <a key={l.label} className="button" href={l.url} target="_blank" rel="noreferrer">
                            {l.label} ↗
                          </a>
                        ))}
                      </div>
                      {copied === "refus" ? (
                        <p className="error" role="alert">
                          Votre navigateur refuse la copie. Le texte est aussi dans le dossier server/ du projet.
                        </p>
                      ) : null}
                      {step.id === "code" ? <GitHubSend project={project!} name={design.project} ready={code.current} title="Envoyer le code" link={github} /> : null}
                      <button type="button" className={done ? undefined : "primary"} onClick={() => finish(step.id)}>
                        {done ? "Refaire cette étape" : "C'est fait"}
                      </button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </div>
      </main>
    </div>
  );
}
