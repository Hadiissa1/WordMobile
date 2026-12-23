/** La barre « Décrivez une modification » sous le téléphone : elle passe la demande à l'onglet IA. */
import { useState } from "react";
import { UiIcon } from "./Brand";

export function PromptBar({ target, busy, onAsk }: { /** Ce que la demande va changer. */ target: string; busy: boolean; onAsk: (prompt: string) => void }) {
  const [text, setText] = useState("");
  return (
    <form
      className="prompt-bar"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy || !text.trim()) return;
        onAsk(text.trim());
        setText("");
      }}
    >
      <UiIcon name="spark" size={22} />
      <input type="text" value={text} maxLength={2000} disabled={busy} aria-label="Demande à l'IA" placeholder={busy ? "L'IA travaille…" : `Décrivez une modification : ${target}…`} onChange={(e) => setText(e.target.value)} />
      <button type="submit" className="primary" disabled={busy || !text.trim()} aria-label="Envoyer à l'IA" title="Envoyer à l'IA">
        <UiIcon name="send" />
      </button>
    </form>
  );
}
