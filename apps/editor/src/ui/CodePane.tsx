/**
 * Le code à côté du téléphone, dans les deux sens : on ajoute un bouton, ses
 * lignes apparaissent ; on change une ligne, l'écran change.
 */
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { CODE_TARGETS, type CodeFile, type GeneratedProject } from "../codegen";
import { diff } from "../codegen/diff";
import { newLines, pieces } from "../codegen/lines";
import type { Design } from "../model/types";
import { Explain } from "./Explain";
import type { CodeState } from "./useCode";
import { UiIcon } from "./Brand";

/** Fichiers rangés comme on les cherche. */
function groups(files: CodeFile[]): [string, CodeFile[]][] {
  const kind = (f: CodeFile) => (f.owners ? "Écrans" : /\btheme\b/i.test(f.path) ? "Thème" : /\b(components|widgets|navigation)\b/i.test(f.path) ? "Composants" : "Projet");
  return ["Écrans", "Thème", "Composants", "Projet"].map((name): [string, CodeFile[]] => [name, files.filter((f) => kind(f) === name)]).filter(([, list]) => list.length > 0);
}

const Row = memo(function Row({ text, path, owner, picked, fresh, own }: { text: string; path: string; owner?: string; picked: boolean; fresh: boolean; own: boolean }) {
  return (
    <span className={`code-line${picked ? " picked" : ""}${fresh ? " fresh" : ""}${own ? " own" : ""}`} data-owner={owner}>
      {pieces(text, path).map((p, i) => (p.kind ? <span key={i} className={`code-${p.kind}`}>{p.text}</span> : p.text))}
      {"\n"}
    </span>
  );
});

/** Lignes d'un fichier avec leur élément : deux « AppButton( » de deux boutons ne se confondent pas. */
const signed = (f: CodeFile | undefined) => (f?.content ?? "").split("\n").map((l, i) => `${l}\0${f?.owners?.[i] ?? ""}`);

/** Attente après la dernière lettre avant que l'écran suive. */
const TYPING_MS = 350;

/** Ce que la personne écrit, tant que son curseur est dans le code. */
interface Typing {
  path: string;
  text: string;
  /** Le design que ce texte a déjà donné. Un autre design est venu d'ailleurs : l'écran a raison. */
  design: Design;
  state: "writing" | "unfinished" | "done";
}

/** À qui sont les lignes pendant la frappe : comme avant, sauf là où on écrit. */
function ownersOf(file: CodeFile, before: string[], lines: string[]): (string | undefined)[] {
  const out: (string | undefined)[] = [];
  let at = 0;
  for (const h of diff(before, lines)) {
    for (; at < h.a0; at++) out.push(file.owners?.[at]);
    for (let i = h.b0; i < h.b1; i++) out.push(file.owners?.[Math.min(h.a0 + i - h.b0, Math.max(h.a0, h.a1 - 1))]);
    at = h.a1;
  }
  for (; at < before.length; at++) out.push(file.owners?.[at]);
  return out;
}
const linesOf = (text: string | undefined) => text?.replace(/\n$/, "").split("\n") ?? [];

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
    const changed = project.files.filter((f) => was.get(f.path) !== f.content && !f.photo);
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

/** Ce que devient le code écrit à la main. */
function Said({ typing, own, lost, onReset }: { typing: Typing | null; own?: { lines: Set<number>; clashes: number }; lost: boolean; onReset: () => void }) {
  const n = own?.lines.size ?? 0;
  const kept = own && typing?.state !== "writing" && typing?.state !== "unfinished";
  let text = "Écrivez dans le code : l'écran change en même temps.";
  if (typing?.state === "writing") text = "Vous écrivez…";
  else if (typing?.state === "unfinished") text = "Il manque une parenthèse, une balise ou un guillemet : l'écran attend.";
  else if (lost) text = "L'écran de ce code n'existe plus. Il est gardé ici, mais ne va pas dans l'application.";
  else if (own?.clashes) text = "Un endroit a changé dans le code et sur l'écran : votre code est gardé.";
  else if (n) text = n === 1 ? "1 ligne à vous : elle est dans l'application, l'écran dessiné ne la montre pas." : `${n} lignes à vous : elles sont dans l'application, l'écran dessiné ne les montre pas.`;
  else if (own) text = "Vous avez retiré des lignes : l'application ne les a plus, l'écran dessiné les montre encore.";
  else if (typing) text = "● L'écran suit votre code.";
  return (
    <div className={`code-said${typing?.state === "unfinished" || own?.clashes ? " warn" : ""}`}>
      <p role="status">{text}</p>
      {kept || lost ? (
        <button type="button" className="quiet" onClick={onReset}>
          {lost ? "Supprimer ce code" : "Reprendre l'écran"}
        </button>
      ) : null}
    </div>
  );
}

export function CodePane({ code, design, screenId, rootId, selected, onSelect, onUndo, onRedo }: { code: CodeState; design: Design; onUndo: () => void; onRedo: () => void; screenId: string; rootId: string; selected: string | null; onSelect: (screenId: string, id: string) => void }) {
  const { project } = code;
  const shown = useShown(project, screenId, selected);
  const [typing, setTyping] = useState<Typing | null>(null);
  const [orphan, setOrphan] = useState<string | null>(null);
  const lost = project?.orphans.find((o) => o.path === orphan);
  // Le fichier où l'on écrit reste ouvert, quoi qu'il change ailleurs.
  const file: CodeFile | undefined = lost ?? project?.files.find((f) => f.path === typing?.path) ?? shown.file;
  const fresh = typing || lost ? null : shown.fresh;
  const own = file && project?.own.get(file.path);
  const area = useRef<HTMLTextAreaElement>(null);
  const typed = useRef<Typing | null>(null);
  typed.current = typing;

  /** Donne à l'écran ce qui est écrit. `leaving` : le curseur est parti, le texte est gardé même incomplet. */
  const send = (leaving: boolean) => {
    const t = typed.current;
    if (!t) return;
    // Déjà lu : il ne reste qu'à montrer le texte de l'application.
    if (t.state === "done") return leaving ? setTyping({ ...t }) : undefined;
    const next = code.write(t.path, t.text, leaving);
    setTyping({ ...t, ...(next ? { design: next, state: "done" } : { state: "unfinished" }) });
  };
  useEffect(() => {
    if (typing?.state !== "writing") return;
    const timer = setTimeout(() => send(false), TYPING_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typing]);
  useEffect(() => {
    if (!typing) return;
    const elsewhere = typing.design !== design;
    // Le curseur est parti et le code est à jour : on montre le texte tel que l'application l'aura.
    if (elsewhere || (code.current && typing.state === "done" && document.activeElement !== area.current)) setTyping(null);
  });

  const choose = (path: string) => {
    setTyping(null);
    const old = project?.orphans.some((o) => o.path === path);
    setOrphan(old ? path : null);
    if (!old) shown.choose(path);
  };
  useEffect(() => setOrphan(null), [screenId, selected]);
  const [copied, setCopied] = useState<"file" | "run" | "failed" | null>(null);
  useEffect(() => setCopied(null), [file, project?.target]);
  const text = typing?.text ?? file?.content.replace(/\n$/, "") ?? "";
  const lines = useMemo(() => text.split("\n"), [text]);
  const owners = useMemo(() => (typing && file ? ownersOf(file, linesOf(file.content), lines) : file?.owners), [typing, file, lines]);
  const scroller = useRef<HTMLDivElement>(null);
  /** L'élément choisi depuis le code : la ligne est déjà sous les yeux. */
  const fromHere = useRef<string | null>(null);

  // Le code suit l'écran : l'élément choisi, puis ce qui vient d'être écrit.
  const mine = selected && selected !== rootId && file?.screenId === screenId ? selected : null;
  const goTo = (what: string) => {
    const box = scroller.current;
    const line = box?.querySelector<HTMLElement>(what);
    if (!box || !line) return;
    const top = line.offsetTop;
    const near = top >= box.scrollTop + 20 && top <= box.scrollTop + box.clientHeight * 0.6;
    // Un élément profond commence loin à droite : on y va aussi. Chasse fixe de 12 px, soit 7,2 px par caractère.
    const spaces = line.textContent?.search(/\S/) ?? 0;
    box.scrollTo?.({ top: near ? box.scrollTop : Math.max(0, top - box.clientHeight / 3), left: (spaces + 45) * 7.2 > box.clientWidth ? Math.max(0, (spaces - 2) * 7.2) : 0 });
  };
  useEffect(() => {
    if (mine && fromHere.current !== mine) goTo(".picked");
    fromHere.current = null;
    // Une autre vue change la largeur du code : l'élément choisi y reste visible.
  }, [mine, file?.path, code.view]);
  useEffect(() => {
    if (fresh) goTo(mine ? ".picked" : ".fresh");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fresh]);

  // Annuler remet un texte d'avant sous le curseur : le navigateur le mettrait à la fin.
  const caret = useRef<[number, number] | null>(null);
  useLayoutEffect(() => {
    if (caret.current && area.current && document.activeElement === area.current) area.current.setSelectionRange(...caret.current);
    caret.current = null;
  }, [text]);

  /** Choisit l'élément de la ligne où est le curseur. */
  const pickLine = () => {
    const el = area.current;
    if (!el || !file?.screenId || el.selectionStart !== el.selectionEnd) return;
    const owner = owners?.[el.value.slice(0, el.selectionStart).split("\n").length - 1];
    if (!owner || (owner === selected && file.screenId === screenId)) return;
    fromHere.current = owner;
    onSelect(file.screenId, owner);
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    if (e.key === "Escape") return el.blur();
    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && (key === "z" || key === "y") && !typing) {
      // Rien d'écrit depuis : Ctrl+Z annule sur l'écran, comme partout.
      e.preventDefault();
      caret.current = [el.selectionStart, el.selectionEnd];
      return key === "y" || e.shiftKey ? onRedo() : onUndo();
    }
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      // La ligne suivante commence au même niveau. `insertText` laisse Ctrl+Z marcher.
      const indent = /[^\n]*$/.exec(el.value.slice(0, el.selectionStart))![0].match(/^ */)![0];
      if (indent && document.execCommand?.("insertText", false, `\n${indent}`)) e.preventDefault();
    }
  };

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
        <Explain id="code" />
        {file && project ? (
          <>
            <select aria-label="Fichier" value={file.path} onChange={(e) => choose(e.target.value)}>
              {groups(project.files.filter((f) => !f.photo)).map(([group, files]) => (
                <optgroup key={group} label={group}>
                  {files.map((f) => (
                    <option key={f.path} value={f.path}>
                      {f.path}
                    </option>
                  ))}
                </optgroup>
              ))}
              {project.orphans.length ? (
                <optgroup label="Sans écran">
                  {project.orphans.map((o) => (
                    <option key={o.path} value={o.path}>
                      {o.path}
                    </option>
                  ))}
                </optgroup>
              ) : null}
            </select>
            <button type="button" className="quiet" onClick={() => copy("file", text)}>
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
        <div key={file.path} ref={scroller} className="code-scroll">
          <div className="code-sheet">
            <pre aria-hidden="true">
              <code>
                {lines.map((line, i) => {
                  const owner = owners?.[i];
                  const isFresh = !!fresh?.lines.has(i);
                  // Une ligne réécrite change de clé : son éclat repart.
                  return <Row key={isFresh ? `${i}-${fresh!.turn}` : i} text={line} path={file.path} owner={owner} picked={!!mine && owner === mine} fresh={isFresh} own={!typing && !!own?.lines.has(i)} />;
                })}
              </code>
            </pre>
            <textarea
              ref={area}
              aria-label={`Contenu de ${file.path}`}
              value={text}
              readOnly={code.stale || !!lost}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              wrap="off"
              onChange={(e) => setTyping({ path: file.path, text: e.target.value, design: typing?.design ?? design, state: "writing" })}
              onClick={pickLine}
              onKeyDown={onKey}
              onBlur={() => send(true)}
            />
          </div>
        </div>
      ) : (
        <p className="code-note muted">{code.unwritten ? null : "Le code arrive dès que le design est vérifié."}</p>
      )}
      {file && project && !code.stale ? <Said typing={typing} own={own} lost={!!lost} onReset={() => (setTyping(null), setOrphan(null), code.reset(file.path))} /> : null}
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
