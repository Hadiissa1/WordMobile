/**
 * Demander un changement depuis le téléphone (étape 18) : on dicte (ou on
 * écrit), on relit, on envoie. L'éditeur ouvert sur l'ordinateur prend la
 * demande et la passe à l'IA ; le téléphone montre où elle en est.
 */
import { useEffect, useState } from "react";
import { explain, type ApiClient, type PhoneRequestKind, type PreviewWatched } from "../api/client";
import { MAX_PROMPT } from "../model/importedPrompt";
import type { Screen } from "../model/types";
import { UiIcon } from "./Brand";
import { MicButton, MicNote, useDictation, VoiceLang } from "./Dictation";

/** Au-delà, l'éditeur n'a pas pris la demande (la même durée est dans la migration 0014). */
const LATE_MS = 15_000;

export function PhoneAsk({ api, watched, screen }: { api: ApiClient; watched: PreviewWatched; screen: Screen }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"edit" | "generate">("edit");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mine, setMine] = useState<{ id: string; kind: PhoneRequestKind } | null>(null);
  const [late, setLate] = useState(false);
  const voice = useDictation(text, MAX_PROMPT, setText);

  // Juste après l'envoi, la dernière lecture parle encore de la demande d'avant.
  const status = mine ? (watched.request_id === mine.id ? watched.request_status : "sent") : null;
  useEffect(() => {
    setLate(false);
    if (status !== "sent") return;
    const t = setTimeout(() => setLate(true), LATE_MS);
    return () => clearTimeout(t);
  }, [mine, status]);

  if (!watched.accepts_requests) return null;
  const running = !late && (status === "sent" || status === "working");

  const send = async (kind: PhoneRequestKind, prompt: string) => {
    if (sending) return;
    voice.cancel();
    setSending(true);
    setError(null);
    try {
      const { id } = await api.sendPhoneRequest({ kind, prompt, screen_id: screen.id });
      setMine({ id, kind });
      if (kind !== "undo") setText("");
      setOpen(false);
    } catch (e) {
      setError(explain(e));
      setOpen(true);
    } finally {
      setSending(false);
    }
  };
  const close = () => {
    voice.cancel();
    setOpen(false);
  };

  return (
    <>
      <button type="button" className="phone-ask-button" aria-label="Demander un changement" aria-expanded={open} disabled={running} onClick={() => setOpen(true)}>
        <UiIcon name="mic" size={22} />
      </button>
      {status && !open ? (
        <div className={`phone-ask-status${status === "failed" || late ? " bad" : ""}`} role="status">
          <span>
            {late
              ? "L'éditeur ne répond pas. Il doit rester ouvert sur l'ordinateur."
              : status === "sent"
                ? "Envoyé à l'éditeur…"
                : status === "working"
                  ? "L'IA travaille… une à deux minutes."
                  : status === "failed"
                    ? (watched.request_message ?? "La demande n'a pas abouti.")
                    : mine?.kind === "undo"
                      ? "Changement annulé."
                      : "C'est fait."}
          </span>
          {status === "done" && mine?.kind !== "undo" ? (
            <button type="button" disabled={sending} onClick={() => void send("undo", "")}>
              Annuler
            </button>
          ) : null}
          {running ? null : (
            <button type="button" onClick={() => setMine(null)}>
              OK
            </button>
          )}
        </div>
      ) : null}
      {open ? (
        <div className="phone-sheet-backdrop" role="presentation" onClick={close}>
          <div className="phone-sheet phone-ask" role="dialog" aria-modal="true" aria-label="Demander un changement" onClick={(e) => e.stopPropagation()}>
            <fieldset className="phone-ask-kinds">
              <legend className="sr-only">Que faire ?</legend>
              <label>
                <input type="radio" name="phone-ask" checked={kind === "edit"} onChange={() => setKind("edit")} /> Modifier « {screen.name} »
              </label>
              <label>
                <input type="radio" name="phone-ask" checked={kind === "generate"} onChange={() => setKind("generate")} /> Nouvel écran
              </label>
            </fieldset>
            <textarea
              rows={5}
              aria-label="Votre demande"
              maxLength={MAX_PROMPT}
              value={text}
              placeholder={kind === "edit" ? "Ex. : ajoute un bouton de partage sous la photo." : "Ex. : un écran de profil avec la photo, les commandes et un bouton pour se déconnecter."}
              onChange={(e) => {
                voice.cancel();
                setText(e.target.value);
              }}
            />
            {voice.supported ? (
              <div className="phone-ask-voice">
                <MicButton state={voice}>Dicter</MicButton>
                <VoiceLang disabled={voice.listening} />
              </div>
            ) : (
              <p className="muted small">Ce navigateur n'a pas de dictée : utilisez la touche micro du clavier.</p>
            )}
            <MicNote state={voice} />
            {error ? (
              <p className="error" role="alert">
                {error}
              </p>
            ) : null}
            <button type="button" className="primary phone-ask-send" disabled={sending || !text.trim()} onClick={() => void send(kind, text.trim())}>
              {sending ? "Envoi…" : "Envoyer à l'IA"}
            </button>
            <button type="button" className="phone-sheet-close" onClick={close}>
              Fermer
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
