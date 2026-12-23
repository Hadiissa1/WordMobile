/** Fenêtre « Sur téléphone » (étape 11) : le QR code, l'état du lien, et l'arrêt. */
import { useMemo, useState } from "react";
import { encode } from "uqr";
import type { CloudLink } from "./CloudPanel";
import type { PhonePreview } from "./usePhonePreview";

/** Adresse qui n'existe que sur cet ordinateur : un téléphone ne peut pas l'ouvrir. */
export function isLocalOnly(url: string): boolean {
  const host = new URL(url).hostname;
  return host === "localhost" || host.endsWith(".localhost") || host === "[::1]" || host.startsWith("127.");
}

export function QrCode({ text }: { text: string }) {
  const { size, path } = useMemo(() => {
    // Marge de 4 modules : la norme la demande pour que tous les téléphones lisent le code.
    const qr = encode(text, { ecc: "M", border: 4 });
    const path = qr.data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ""))).join("");
    return { size: qr.size, path };
  }, [text]);
  return (
    <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="QR code de l'aperçu" shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

export function PhoneDialog({ state, apiUrl, signedIn, link, valid, onOpenCloud, onClose }: { state: PhonePreview; apiUrl: string; signedIn: boolean; link: CloudLink | null; valid: boolean; onOpenCloud: () => void; onClose: () => void }) {
  const { live } = state;
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard?.writeText(live!.url).then(() => setCopied(true), () => undefined);
  return (
    <div className="dialog-backdrop" role="presentation" onClick={onClose}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="Aperçu sur téléphone" onClick={(e) => e.stopPropagation()}>
        <header className="dialog-head">
          <h3>Aperçu sur téléphone</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer">
            ✕
          </button>
        </header>
        {!signedIn || !link ? (
          <>
            <p className="notice">{signedIn ? "Ouvrez ou créez un projet en ligne : le téléphone lit le design par le serveur." : "Connectez-vous et ouvrez un projet : le téléphone lit le design par le serveur."}</p>
            <button type="button" className="primary" onClick={onOpenCloud}>
              {signedIn ? "Projets en ligne" : "Se connecter"}
            </button>
          </>
        ) : live ? (
          <div className="phone-share">
            <QrCode text={live.url} />
            <div>
              <p role="status">
                <strong>{live.watching ? "● Téléphone connecté" : "○ En attente du téléphone"}</strong>
              </p>
              <p>{live.watching ? "Vous pouvez fermer cette fenêtre : chaque changement arrive sur le téléphone, sans enregistrer." : "Ouvrez l'appareil photo du téléphone et visez le QR code. Aucun compte ni application n'est nécessaire."}</p>
              <p className="muted small">Lien valable jusqu'à {new Date(live.expiresAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}. Toute personne qui l'a peut voir ce design, sans les notes{live.accepts ? ", et demander des changements à l'IA" : ", mais pas le modifier"}.</p>
              <label className="checkbox">
                <input type="checkbox" checked={live.accepts} onChange={(e) => void state.allow(e.target.checked)} />
                Accepter les demandes de ce téléphone
              </label>
              <p className="field-hint">Un micro apparaît sur le téléphone : dictez un changement ou un nouvel écran. L'IA le fait ici, sur votre quota, et vous pouvez l'annuler. Gardez l'éditeur ouvert.</p>
              <div className="row-fields">
                <button type="button" onClick={copy}>
                  {copied ? "Lien copié" : "Copier le lien"}
                </button>
                <button type="button" className="danger" onClick={state.stop}>
                  Arrêter l'aperçu
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            <p>Voyez « {link.projectName} » en taille réelle sur votre téléphone, avec ses liens entre écrans et ses animations. Il suit vos changements en direct.</p>
            <button type="button" className="primary" disabled={state.opening || !valid} onClick={() => void state.open()}>
              {state.opening ? "Création du lien…" : "Afficher le QR code"}
            </button>
          </>
        )}
        {signedIn && link && !valid ? <p className="notice small">Le design a des problèmes à corriger. {live ? "Le téléphone garde la dernière version sans erreur." : "Corrigez-les pour ouvrir l'aperçu."}</p> : null}
        {signedIn && link && [window.location.href, apiUrl].some(isLocalOnly) ? (
          <p className="notice small">L'éditeur ou le serveur tourne sur cet ordinateur seulement (localhost) : un téléphone ne pourra pas ouvrir ce lien. Voir « Essayer sur son réseau Wi-Fi » dans docs/27.</p>
        ) : null}
        {state.error ? (
          <p className="error" role="alert">
            {state.error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
