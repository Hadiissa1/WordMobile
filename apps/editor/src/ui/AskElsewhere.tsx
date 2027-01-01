/** Passer sa demande par Claude ou ChatGPT, avec son abonnement : sans clé d'API sur le serveur. */
import { useState } from "react";
import { HowTo } from "./HowTo";

export function AskElsewhere({ address, request }: { /** Adresse à donner à Claude ou ChatGPT. */ address: string; /** Demande déjà écrite, avec le projet et l'écran. */ request: string | null }) {
  const [said, setSaid] = useState("");
  const copy = (text: string, ok: string) => void (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject(new Error("presse-papiers absent"))).then(() => setSaid(ok), () => setSaid("La copie n'a pas marché : sélectionnez le texte, puis copiez-le."));
  return (
    <section className="ask-elsewhere">
      <strong>Avec Claude ou ChatGPT</strong>
      <p>Votre abonnement suffit, il n'y a rien à payer en plus.</p>
      <HowTo video="claude" title="Voir comment faire, en vidéo" time="1:14" />
      <ol>
        <li>
          Une seule fois : ajoutez WordMobile dans les connecteurs de Claude ou les plugins de ChatGPT, avec cette adresse.
          <code>{address}</code>
          <button type="button" onClick={() => copy(address, "Adresse copiée.")}>
            Copier l'adresse
          </button>
        </li>
        <li>
          {request ? "Collez-lui votre demande." : "Écrivez-lui ce que vous voulez changer."}
          {request ? (
            <>
              <blockquote>{request}</blockquote>
              <button type="button" className="primary" onClick={() => copy(request, "Demande copiée.")}>
                Copier ma demande
              </button>
            </>
          ) : null}
        </li>
        <li>Gardez le projet en ligne ouvert ici : il se met à jour tout seul.</li>
      </ol>
      <p role="status">{said}</p>
    </section>
  );
}
