/**
 * Onglet Notes (étape 9) : écrire une consigne sur l'élément sélectionné (ou
 * sur tout l'écran), suivre celles qui restent à faire, marquer les réglées.
 */
import { useEffect, useState, type FormEvent, type KeyboardEvent } from "react";
import { addNote, countOpen, MAX_NOTE_CHARS, MAX_NOTES, replaceNote, screenNotes, type Note, type PlacedNote } from "../model/notes";
import { findById } from "../model/tree";
import type { Design, Element } from "../model/types";
import type { CloudLink } from "./CloudPanel";
import { Field } from "./fields";
import { typeName } from "./Inspector";

export function NotesPanel({
  design,
  screenIndex,
  selected,
  link,
  dirty,
  onChange,
  onSelect,
  onScreen,
  onOpenCloud,
}: {
  design: Design;
  screenIndex: number;
  selected: string | null;
  link: CloudLink | null;
  /** Des changements ne sont pas encore enregistrés en ligne. */
  dirty: boolean;
  onChange: (root: Element) => void;
  onSelect: (id: string | null) => void;
  onScreen: (index: number) => void;
  onOpenCloud: () => void;
}) {
  const root = design.screens[screenIndex].root;
  const target = (selected && findById(root, selected)) || root;
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<{ note: Note; text: string } | null>(null);
  useEffect(() => setEditing(null), [screenIndex]);

  const notes = screenNotes(root);
  const open = notes.filter((n) => !n.note.done);
  const done = notes.filter((n) => n.note.done);
  const full = (target.notes?.length ?? 0) >= MAX_NOTES;
  const others = design.screens.map((s, index) => ({ index, name: s.name, count: countOpen(s.root) })).filter((s) => s.index !== screenIndex && s.count > 0);

  const add = () => {
    const next = addNote(root, target.id, text);
    if (next === root) return;
    onChange(next);
    setText("");
  };
  const saveEdit = (p: PlacedNote) => {
    const clean = editing?.text.trim();
    if (!clean) return;
    if (clean !== p.note.text) onChange(replaceNote(root, p.el.id, p.note, { ...p.note, text: clean }));
    setEditing(null);
  };
  const submitOnCtrlEnter = (run: () => void) => (e: KeyboardEvent) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      run();
    }
  };

  const row = (p: PlacedNote, key: string) => (
    <li key={key} className={`note${p.note.done ? " done" : ""}${selected === p.el.id ? " picked" : ""}`}>
      <button type="button" className="link small" onClick={() => onSelect(p.el.id === root.id ? null : p.el.id)}>
        {p.el.id === root.id ? "Tout l'écran" : `${typeName(p.el.type)} ${p.el.id}`}
      </button>
      {editing?.note === p.note ? (
        <>
          <textarea aria-label="Texte de la note" rows={3} maxLength={MAX_NOTE_CHARS} value={editing.text} autoFocus onChange={(e) => setEditing({ note: p.note, text: e.target.value })} onKeyDown={submitOnCtrlEnter(() => saveEdit(p))} />
          <div className="note-actions">
            <button type="button" onClick={() => saveEdit(p)} disabled={!editing.text.trim()}>
              Valider
            </button>
            <button type="button" onClick={() => setEditing(null)}>
              Annuler
            </button>
          </div>
        </>
      ) : (
        <>
          <p>{p.note.text}</p>
          <div className="note-actions">
            {p.note.done ? (
              <button type="button" onClick={() => onChange(replaceNote(root, p.el.id, p.note, { text: p.note.text }))}>
                Rouvrir
              </button>
            ) : (
              <>
                <button type="button" onClick={() => onChange(replaceNote(root, p.el.id, p.note, { ...p.note, done: true }))}>
                  ✓ Réglée
                </button>
                <button type="button" onClick={() => setEditing({ note: p.note, text: p.note.text })}>
                  Modifier
                </button>
              </>
            )}
            <button type="button" className="danger" onClick={() => onChange(replaceNote(root, p.el.id, p.note, null))}>
              Supprimer
            </button>
          </div>
        </>
      )}
    </li>
  );

  return (
    <div className="notes-panel">
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          add();
        }}
      >
        <Field
          label={target === root ? "Note sur tout l'écran" : `Note sur : ${typeName(target.type)} ${target.id}`}
          hint={full ? `${MAX_NOTES} notes au plus par élément : supprimez-en une.` : target === root ? "Sélectionnez un élément dans l'écran pour poser la note dessus." : undefined}
        >
          <textarea value={text} rows={3} maxLength={MAX_NOTE_CHARS} placeholder="Ex. : au toucher, ouvrir la fiche du produit." onChange={(e) => setText(e.target.value)} onKeyDown={submitOnCtrlEnter(add)} />
        </Field>
        <button type="submit" className="primary" disabled={!text.trim() || full}>
          Ajouter la note
        </button>
      </form>

      {open.length ? (
        <p className="notice small" role="note">
          {!link ? (
            <>
              Claude Code lit les notes d'un projet en ligne.{" "}
              <button type="button" className="link" onClick={onOpenCloud}>
                Mettre ce design en ligne
              </button>
            </>
          ) : dirty ? (
            "Enregistrez le design pour que Claude Code reçoive les dernières notes."
          ) : (
            "Claude Code recevra ces notes en lisant l'écran."
          )}
        </p>
      ) : null}

      <h4>À faire ({open.length})</h4>
      {open.length ? (
        <ul className="note-list" aria-label="Notes à faire">
          {open.map((p, i) => row(p, `o${i}`))}
        </ul>
      ) : (
        <p className="muted small">Aucune note à faire sur cet écran.</p>
      )}

      {done.length ? (
        <>
          <h4>Réglées ({done.length})</h4>
          <ul className="note-list" aria-label="Notes réglées">
            {done.map((p, i) => row(p, `d${i}`))}
          </ul>
        </>
      ) : null}

      {others.length ? (
        <>
          <h4>Autres écrans</h4>
          <div className="note-actions">
            {others.map((s) => (
              <button key={s.index} type="button" onClick={() => onScreen(s.index)}>
                {s.name} ({s.count})
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
