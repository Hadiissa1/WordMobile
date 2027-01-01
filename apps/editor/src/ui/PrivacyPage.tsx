/**
 * Ce que WordMobile sait de chacun (`/confidentialite`). Google demande cette
 * page pour ouvrir sa connexion à tout le monde.
 *
 * Elle décrit ce que le code fait vraiment : une donnée ou un service de plus
 * s'écrit ici dans la même PR.
 */
import { useEffect } from "react";
import { AppearanceSwitch } from "./AppearanceSwitch";
import { HomeLink } from "./Brand";
import "./account.css";

/** Le jour où le texte a changé pour la dernière fois. */
const UPDATED = "1er janvier 2027";

export function PrivacyPage({ contact = import.meta.env.VITE_CONTACT_EMAIL }: { contact?: string }) {
  useEffect(() => {
    document.title = "Confidentialité, WordMobile";
  }, []);
  const write = contact ? <a href={`mailto:${contact}`}>{contact}</a> : "la personne qui vous a donné l'adresse de ce site";
  return (
    <div className="space">
      <header className="space-bar">
        <HomeLink />
        <AppearanceSwitch />
      </header>
      <main className="privacy">
        <h1>Confidentialité</h1>
        <p className="space-lead">WordMobile garde ce qu'il faut pour retrouver vos projets, et rien d'autre. Aucune publicité, aucun outil de mesure d'audience, aucune vente de données.</p>

        <h2>Sans compte</h2>
        <p>Votre design et vos réglages restent dans votre navigateur. Rien n'est enregistré sur notre serveur.</p>

        <h2>Avec un compte</h2>
        <ul>
          <li>
            <strong>Votre identité</strong> : votre adresse e-mail, votre nom et l'adresse de votre photo de profil, donnés par Google ou GitHub, ou la seule adresse e-mail si vous vous connectez avec elle. WordMobile ne reçoit jamais votre mot de passe.
          </li>
          <li>
            <strong>Vos projets</strong> : écrans, versions, code, photos et captures que vous y mettez, et les membres de vos équipes.
          </li>
          <li>
            <strong>Un journal d'activité</strong> : qui a changé quoi, quand, et depuis quelle adresse IP. Il sert à protéger les comptes. Il ne peut pas être modifié, et sa durée de conservation sera fixée avant l'ouverture à tout le monde.
          </li>
        </ul>

        <h2>La connexion avec Google</h2>
        <p>Nous demandons seulement votre adresse e-mail, votre nom et votre photo de profil. Ils servent à vous reconnaître, jamais à autre chose. WordMobile n'a accès ni à vos e-mails, ni à vos fichiers, ni à vos contacts. Vous pouvez retirer cet accès dans les réglages de votre compte Google.</p>

        <h2>Le lien avec GitHub</h2>
        <p>Si vous reliez GitHub, nous gardons le nom de votre compte GitHub et un accès chiffré, limité aux dépôts que vous choisissez. Il sert seulement à y envoyer le code de votre application, quand vous le demandez. Vous pouvez le retirer à tout moment dans votre espace, partie Connecteurs.</p>

        <h2>Qui peut voir vos projets</h2>
        <p>Vous, les personnes que vous invitez, et les applications que vous reliez vous-même, comme Claude ou ChatGPT. Un accès se retire dans votre espace. Un lien d'aperçu sur téléphone montre le projet à ceux qui l'ont.</p>

        <h2>Où sont vos données</h2>
        <ul>
          <li>Supabase, en Irlande : comptes et projets.</li>
          <li>Render, en Allemagne : le serveur.</li>
          <li>Cloudflare : les pages du site.</li>
        </ul>

        <h2>Vos droits</h2>
        <p>Vous pouvez télécharger ou supprimer chaque projet dans votre espace. Pour voir, corriger ou effacer votre compte et vos données, écrivez à {write}.</p>

        <p className="muted small">Dernière modification : {UPDATED}.</p>
      </main>
    </div>
  );
}
