/** Exporter : le fichier du design, le brief pour Claude Code et l'accès au serveur MCP. */
import { missingPhotos } from "../photos/export";
import { useEffect, useRef, useState } from "react";
import { briefText, fileName } from "../model/brief";
import { databaseOf, hostingOf } from "../model/services";
import { findTarget } from "../model/targets";
import { CODE_TARGETS } from "../codegen";
import type { Design, Screen } from "../model/types";
import { Explain } from "./Explain";
import { Brand } from "./Brand";
import type { CloudLink } from "./CloudPanel";
import type { CodeState } from "./useCode";
import { GitHubSend } from "./GitHubSend";
import type { GitHubLink } from "./useGitHubLink";
import { Thumb } from "./StartPage";

export function ExportPage({ design, screen, link, dirty, problems, apiUrl, code, github, onDownload, onLaunch, onCheck, onOpenCloud, onClose }: {
  design: Design;
  screen: Screen;
  link: CloudLink | null;
  dirty: boolean;
  /** Problèmes de format encore ouverts. */
  problems: number;
  apiUrl: string;
  code: CodeState;
  github: GitHubLink | null;
  onDownload: () => void;
  onLaunch: () => void;
  onCheck: () => void;
  onOpenCloud: () => void;
  onClose: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const [copied, setCopied] = useState<"brief" | "mcp" | "failed" | null>(null);
  // En ligne et enregistré : Claude Code lit la même version que l'éditeur.
  const online = link?.revision ? link : null;
  const brief = briefText(design, online);
  const command = `claude mcp add --transport http wordmobile ${apiUrl.replace(/\/+$/, "")}/mcp`;
  const copy = (what: "brief" | "mcp", text: string) =>
    void (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject(new Error("presse-papiers absent"))).then(
      () => setCopied(what),
      () => setCopied("failed"),
    );
  const lost = code.project ? missingPhotos(code.project) : [];
  const target = findTarget(design.target)?.name ?? design.target ?? "techno pas encore choisie";
  const server = design.services ? ` · ${databaseOf(design.services.database).name} et ${hostingOf(design.services.hosting).name}` : "";

  return (
    <div className="page" role="region" aria-label="Exporter le design">
      <header className="topbar">
        <Brand />
        <div className="cloud">
          <button type="button" onClick={onClose}>
            ← Retour au studio
          </button>
        </div>
      </header>
      <main className="page-main">
        <h1 ref={heading} tabIndex={-1}>
          Exporter {design.project}
        </h1>
        <p className="page-lead">
          {problems ? `${problems} problème${problems > 1 ? "s" : ""} à corriger` : "Format validé"} · {target}
          {server} · JSON {design.version} · {design.screens.length} écran{design.screens.length > 1 ? "s" : ""}
        </p>
        <Explain id="code" from={10.3} />
        <div className="page-split">
          <div className="page-card">
            <span className={`pill${problems ? " bad" : ""}`}>{problems ? "Attention requise" : "Prêt pour Claude Code"}</span>
            {problems ? (
              <p className="notice">
                Le design a des problèmes de format.{" "}
                <button type="button" className="link" onClick={onClose}>
                  Les corriger dans le studio
                </button>
              </p>
            ) : null}
            {link && dirty ? <p className="notice">Des changements ne sont pas encore enregistrés en ligne : Claude Code lirait la version précédente.</p> : null}

            {code.project ? (
              <section className="page-row launch-offer">
                <div>
                  <h2>Mettre l'application en ligne</h2>
                  <p>Sa base, son serveur, puis votre téléphone : une étape à la fois, avec les liens et les textes à copier.</p>
                </div>
                <button type="button" className="primary" onClick={onLaunch}>
                  {design.services ? "Continuer pas à pas" : "Commencer pas à pas"}
                </button>
              </section>
            ) : null}

            <section className="page-row">
              <div>
                <h2>1. L'application</h2>
                {code.project ? (
                  <>
                    <p>Le projet {CODE_TARGETS.find((t) => t.id === code.project!.target)!.name} complet : {code.project.files.length} fichiers, prêts à lancer dans leur dossier avec :</p>
                    <code>{code.project.run.join(" && ")}</code>
                    {lost.length ? <p className="notice">{lost.length > 1 ? `${lost.length} photos manquent` : "Une photo manque"} dans ce navigateur ({lost.join(", ")}) : un carré gris la remplace. Importez-la de nouveau dans « Photos ».</p> : null}
                  </>
                ) : (
                  <p>{code.unwritten ? `WordMobile n'écrit pas encore le code ${code.unwritten} : Claude Code l'écrit à partir du brief.` : "Le code arrive dès que le design est corrigé."}</p>
                )}
              </div>
              {code.project ? (
                <button type="button" onClick={code.download}>
                  Télécharger le projet
                </button>
              ) : null}
            </section>

            {code.project ? <GitHubSend project={code.project} name={design.project} ready={code.current} link={github} /> : null}

            <section className="page-row">
              <div>
                <h2>3. Le brief</h2>
                <p>{online ? `Dit à Claude Code de lire « ${online.projectName} » en ligne et comment l'appliquer.` : "À donner à Claude Code avec le fichier du design."}</p>
              </div>
              <button type="button" onClick={() => copy("brief", brief)}>
                {copied === "brief" ? "Brief copié ✓" : "Copier le brief"}
              </button>
            </section>
            <details>
              <summary>Lire le brief</summary>
              <pre>{brief}</pre>
            </details>

            <section className="page-row">
              <div>
                <h2>4. L'accès de Claude Code</h2>
                <p>{online ? "À lancer une fois dans votre terminal, puis /mcp dans Claude Code pour vous connecter." : "Demande un projet en ligne : Claude Code lit alors les écrans sans fichier."}</p>
                {online ? <code>{command}</code> : null}
              </div>
              {online ? (
                <button type="button" onClick={() => copy("mcp", command)}>
                  {copied === "mcp" ? "Commande copiée ✓" : "Copier la commande"}
                </button>
              ) : (
                <button type="button" onClick={onOpenCloud}>
                  Mettre en ligne
                </button>
              )}
            </section>

            <section className="page-row">
              <div>
                <h2>5. Le fichier</h2>
                <p>
                  {fileName(design)} : écrans, thème, liens et notes. Il se rouvre dans WordMobile.
                </p>
              </div>
              <button type="button" onClick={onDownload}>
                Télécharger le fichier
              </button>
            </section>
            {copied === "failed" ? (
              <p className="error" role="alert">
                Votre navigateur refuse la copie : ouvrez « Lire le brief » et copiez le texte.
              </p>
            ) : null}
            <button type="button" className="quiet" onClick={onCheck}>
              Vérifier l'écran avant l'export
            </button>
          </div>
          <div className="page-side">
            <Thumb design={design} screen={screen} width={270} />
            <span>{screen.name}</span>
          </div>
        </div>
      </main>
    </div>
  );
}
