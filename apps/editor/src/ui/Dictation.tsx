/** Dictée (étape 18) : le bouton micro, l'accord avant la première écoute, et la langue. */
import { useCallback, useEffect, useRef, useState } from "react";
import { appendHeard, defaultLang, heardText, recognitionClass, VOICE_LANGS, voiceError, type Recognition } from "../model/speech";
import { UiIcon } from "./Brand";

const OK_KEY = "wordmobile.voice.ok";
const LANG_KEY = "wordmobile.voice.lang";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* le choix vaut alors pour cette visite */
  }
}

/** La langue se relit à chaque écoute : un seul réglage pour toute la page. */
const currentLang = () => read(LANG_KEY) ?? defaultLang(navigator.language);

export interface Dictation {
  /** Faux si le navigateur ne sait pas écouter (Firefox) : le bouton n'apparaît pas. */
  supported: boolean;
  listening: boolean;
  /** L'accord est demandé avant la première écoute. */
  asking: boolean;
  error: string | null;
  toggle: () => void;
  answer: (yes: boolean) => void;
  /** Arrête tout de suite, sans écrire la fin : le texte est repris au clavier, ou envoyé. */
  cancel: () => void;
}

export function useDictation(value: string, max: number, onText: (text: string) => void): Dictation {
  const [listening, setListening] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = useRef<Recognition | null>(null);
  const write_ = useRef(onText);
  write_.current = onText;

  const cancel = useCallback(() => {
    const r = current.current;
    current.current = null;
    setListening(false);
    r?.abort();
  }, []);
  useEffect(() => cancel, [cancel]);
  // Page cachée (appel reçu, autre onglet) : le micro ne reste pas ouvert.
  useEffect(() => {
    const hidden = () => document.visibilityState === "hidden" && cancel();
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  }, [cancel]);

  const start = () => {
    const Recognizer = recognitionClass();
    if (!Recognizer) return;
    if (!window.isSecureContext) return setError("Le micro ne marche que sur une adresse https. Utilisez le micro du clavier, ou écrivez la demande.");
    const before = value;
    const r = new Recognizer();
    r.lang = currentLang();
    r.continuous = true;
    r.interimResults = true;
    // Un ancien écouteur peut encore parler après son arrêt : on ne l'écoute plus.
    r.onresult = (e) => current.current === r && write_.current(appendHeard(before, heardText(e.results), max));
    r.onerror = (e) => current.current === r && setError(voiceError(e.error));
    r.onend = () => {
      if (current.current !== r) return;
      current.current = null;
      setListening(false);
    };
    setError(null);
    try {
      r.start();
      current.current = r;
      setListening(true);
    } catch {
      setError(voiceError(""));
    }
  };

  return {
    supported: !!recognitionClass(),
    listening,
    asking,
    error,
    toggle: () => {
      // `stop` laisse arriver les derniers mots ; `onend` éteint le bouton.
      if (current.current) return current.current.stop();
      if (read(OK_KEY)) return start();
      setAsking(true);
    },
    answer: (yes) => {
      setAsking(false);
      if (!yes) return;
      write(OK_KEY, "1");
      start();
    },
    cancel,
  };
}

export function MicButton({ state, disabled, children }: { state: Dictation; disabled?: boolean; children?: string }) {
  if (!state.supported) return null;
  const label = state.listening ? "Arrêter la dictée" : "Dicter";
  return (
    <button type="button" className={`mic${state.listening ? " on" : ""}`} disabled={disabled} aria-pressed={state.listening} aria-label={label} title={label} onClick={state.toggle}>
      <UiIcon name="mic" />
      {children ? <span>{state.listening ? "J'écoute…" : children}</span> : null}
    </button>
  );
}

/** Accord ou erreur ; rien le reste du temps. */
export function MicNote({ state }: { state: Dictation }) {
  if (state.asking) {
    return (
      <div className="mic-note notice small" role="alertdialog" aria-label="Utiliser le micro">
        <p>
          C'est votre navigateur qui transforme la voix en texte. Selon l'appareil, le son peut partir chez son éditeur (Apple, Google…). WordMobile ne reçoit que le texte, quand vous l'envoyez.
        </p>
        <div className="row-fields">
          <button type="button" className="primary" onClick={() => state.answer(true)}>
            Utiliser le micro
          </button>
          <button type="button" onClick={() => state.answer(false)}>
            Non merci
          </button>
        </div>
      </div>
    );
  }
  return state.error ? (
    <p className="mic-note notice small" role="alert">
      {state.error}
    </p>
  ) : null;
}

export function VoiceLang({ disabled }: { disabled?: boolean }) {
  const [lang, setLang] = useState(currentLang);
  if (!recognitionClass()) return null;
  return (
    <select
      className="voice-lang"
      aria-label="Langue de la dictée"
      value={lang}
      disabled={disabled}
      onChange={(e) => {
        write(LANG_KEY, e.target.value);
        setLang(e.target.value);
      }}
    >
      {VOICE_LANGS.map(([code, label]) => (
        <option key={code} value={code}>
          {label}
        </option>
      ))}
    </select>
  );
}
