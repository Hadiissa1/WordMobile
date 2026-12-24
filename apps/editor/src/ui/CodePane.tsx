/** Le code à côté du téléphone : on ajoute un bouton, ses lignes apparaissent. */
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { CODE_TARGETS, type CodeFile, type GeneratedProject } from "../codegen";
import { newLines, pieces } from "../codegen/lines";
import type { CodeState } from "./useCode";
import { UiIcon } from "./Brand";

/** Fichiers rangés comme on les cherche. */
function groups(files: CodeFile[]): [string, CodeFile[]][] {
  const kind = (f: CodeFile) => (f.owners ? "Écrans" : /\btheme\b/i.test(f.path) ? "Thème" : /\b(components|widgets|navigation)\b/i.test(f.path) ? "Composants" : "Projet");
  return ["Écrans", "Thème", "Composants", "Projet"].map((name): [string, CodeFile[]] => [name, files.filter((f) => kind(f) === name)]).filter(([, list]) => list.length > 0);
}

const Row = memo(function Row({ text, path, owner, picked, fresh }: { text: string; path: string; owner?: string; picked: boolean; fresh: boolean }) {
  return (
    <span className={`code-line${picked ? " picked" : ""}${fresh ? " fresh" : ""}`} data-owner={owner}>
      {pieces(text, path).map((p, i) => (p.kind ? <span key={i} className={`code-${p.kind}`}>{p.text}</span> : p.text))}
      {"\n"}
    </span>
  );
});

/** Lignes d'un fichier avec leur élément : deux « AppButton( » de deux boutons ne se confondent pas. */
const signed = (f: CodeFile | undefined) => (f?.content ?? "").split("\n").map((l, i) => `${l}\0${f?.owners?.[i] ?? ""}`);

/** Le fichier à montrer : celui qu'on a choisi, sinon celui qui vient de changer, sinon l'écran ouvert. */
function useShown(project: GeneratedProject | null, screenId: string, selected: string | null) {
  const [path, setPath] = useState<string | null>(null);
  const [fresh, setFresh] = useState<{ path: string; lines: Set<number>; turn: number } | null>(null);
  const before = useRef<GeneratedProject | null>(null);
  const chosen = useRef(false);
  const ofScreen = project?.files.find((f) => f.screenId === screenId)?.path;
  useEffect(() => {
    chosen.current = false;
    setPath(null);
  }, [screenId, selected]);
  useEffect(() => {
    const old = before.current;
    before.current = project;
    if (!project || !old || old === project || old.target !== project.target) return;
    const was = new Map(old.files.map((f) => [f.path, f.content]));
    const changed = project.files.filter((f) => was.get(f.path) !== f.content);
    if (!changed.length) return;
    const shown = changed.find((f) => f.path === (path ?? ofScreen)) ?? changed.find((f) => f.path === ofScreen) ?? changed.find((f) => /\btheme\b/i.test(f.path)) ?? changed[0];
    if (!chosen.current) setPath(shown.path === ofScreen ? null : shown.path);
    setFresh((f) => ({ path: shown.path, lines: newLines(signed(old.files.find((f) => f.path === shown.path)), signed(shown)), turn: (f?.turn ?? 0) + 1 }));
    // Seul un nouveau code fait changer de fichier.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project]);
  const file = project?.files.find((f) => f.path === path) ?? project?.files.find((f) => f.path === ofScreen) ?? project?.files[0];
  const choose = (p: string) => {
    chosen.current = true;
    setPath(p);
  };
  return { file, choose, fresh: fresh && fresh.path === file?.path ? fresh : null };
}

export function CodePane({ code, screenId, rootId, selected, onSelect }: { code: CodeState; screenId: string; rootId: string; selected: string | null; onSelect: (screenId: string, id: string) => void }) {
  const { project } = code;
  const { file, choose, fresh } = useShown(project, screenId, selected);
  const [copied, setCopied] = useState<"file" | "run" | "failed" | null>(null);
  useEffect(() => setCopied(null), [file, project?.target]);
  const lines = useMemo(() => file?.content.replace(/\n$/, "").split("\n") ?? [], [file]);
  const scroller = useRef<HTMLPreElement>(null);

  // Le code suit l'écran : l'élément choisi, puis ce qui vient d'être écrit.
  const mine = selected && selected !== rootId && file?.screenId === screenId ? selected : null;
  const goTo = (what: string) => {
    const box = scroller.current;
    const line = box?.querySelector<HTMLElement>(what);
    if (!box || !line) return;
    const top = line.offsetTop - box.offsetTop;
    const near = top >= box.scrollTop + 20 && top <= box.scrollTop + box.clientHeight * 0.6;
    // Un élément profond commence loin à droite : on y va aussi. Chasse fixe de 12 px, soit 7,2 px par caractère.
    const spaces = line.textContent?.search(/\S/) ?? 0;
    box.scrollTo?.({ top: near ? box.scrollTop : Math.max(0, top - box.clientHeight / 3), left: (spaces + 45) * 7.2 > box.clientWidth ? Math.max(0, (spaces - 2) * 7.2) : 0 });
  };
  useEffect(() => {
    if (mine) goTo(".picked");
    // Une autre vue change la largeur du code : l'élément choisi y reste visible.
  }, [mine, file?.path, code.view]);
  useEffect(() => {
    if (fresh) goTo(mine ? ".picked" : ".fresh");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fresh]);

  const copy = (what: "file" | "run", text: string) =>
    void (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject(new Error("presse-papiers absent"))).then(
      () => setCopied(what),
      () => setCopied("failed"),
    );
  const name = CODE_TARGETS.find((t) => t.id === project?.target)?.name;

  return (
    <section className="code-pane" aria-label="Code de l'application">
      <header>
        <h3>Code{name ? <span className="muted"> {name}</span> : null}</h3>
        {file && project ? (
          <>
            <select aria-label="Fichier" value={file.path} onChange={(e) => choose(e.target.value)}>
              {groups(project.files).map(([group, files]) => (
                <optgroup key={group} label={group}>
                  {files.map((f) => (
                    <option key={f.path} value={f.path}>
                      {f.path}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <button type="button" className="quiet" onClick={() => copy("file", file.content)}>
              {copied === "file" ? "Copié ✓" : "Copier"}
            </button>
          </>
        ) : null}
        <button type="button" className="quiet square code-close" aria-label="Masquer le code" title="Masquer le code" onClick={() => code.setView("phone")}>
          ×
        </button>
      </header>
      {code.unwritten ? (
        <div className="code-note">
          <p>
            WordMobile n'écrit pas encore le code {code.unwritten}. Claude Code l'écrit à partir du design (Exporter). Le même écran, tout de suite, en :
          </p>
          <div className="row-fields">
            {CODE_TARGETS.map((t) => (
              <button key={t.id} type="button" aria-pressed={project?.target === t.id} onClick={() => code.showAs(t.id)}>
                {t.name}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {code.stale ? <p className="code-note warn">Le design a un problème à corriger : voici le code d'avant.</p> : null}
      {file ? (
        <pre
          key={file.path}
          ref={scroller}
          tabIndex={0}
          aria-label={`Contenu de ${file.path}`}
          onClick={(e) => {
            // Du texte est surligné : la personne copie, elle ne choisit pas un élément.
            if (window.getSelection()?.toString()) return;
            const owner = (e.target as HTMLElement).closest<HTMLElement>("[data-owner]")?.dataset.owner;
            if (owner && file.screenId) onSelect(file.screenId, owner);
          }}
        >
          <code>
            {lines.map((text, i) => {
              const owner = file.owners?.[i];
              const isFresh = !!fresh?.lines.has(i);
              // Une ligne réécrite change de clé : son éclat repart.
              return <Row key={isFresh ? `${i}-${fresh!.turn}` : i} text={text} path={file.path} owner={owner} picked={!!mine && owner === mine} fresh={isFresh} />;
            })}
          </code>
        </pre>
      ) : (
        <p className="code-note muted">{code.unwritten ? null : "Le code arrive dès que le design est vérifié."}</p>
      )}
      {project ? (
        <footer>
          {code.folder ? (
            <>
              <p role="status">
                {code.folder.saving ? "Écriture…" : "● À jour"} dans <strong>{code.folder.name}</strong>
              </p>
              {code.folder.kept.length ? (
                <p className="small" title={code.folder.kept.join("\n")}>
                  {code.folder.kept.length === 1 ? `${code.folder.kept[0]} a été changé ailleurs : WordMobile n'y touche plus.` : `${code.folder.kept.length} fichiers ont été changés ailleurs : WordMobile n'y touche plus.`}
                </p>
              ) : null}
              <div className="code-run">
                <code>{project.run.join(" && ")}</code>
                <button type="button" className="quiet" onClick={() => copy("run", project.run.join(" && "))}>
                  {copied === "run" ? "Copié ✓" : "Copier"}
                </button>
              </div>
            </>
          ) : null}
          {code.error ? <p className="error" role="alert">{code.error}</p> : null}
          {copied === "failed" ? <p className="error" role="alert">Votre navigateur refuse la copie : sélectionnez le texte.</p> : null}
          <div className="code-actions">
            <button type="button" onClick={code.download} title="Tout le projet, prêt à lancer">
              <UiIcon name="download" size={16} /> Télécharger le projet
            </button>
            {code.folder ? (
              <button type="button" onClick={code.unlink}>
                Ne plus relier
              </button>
            ) : (
              <button type="button" onClick={() => void code.link()} disabled={!code.canLink} title={code.canLink ? "Écrire chaque changement dans un dossier de votre ordinateur : l'application lancée se met à jour toute seule" : "Votre navigateur ne sait pas écrire dans un dossier : utilisez Chrome ou Edge sur un ordinateur"}>
                Relier un dossier
              </button>
            )}
          </div>
        </footer>
      ) : null}
    </section>
  );
}
