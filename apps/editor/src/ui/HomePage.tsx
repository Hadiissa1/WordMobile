/**
 * La page d'accueil (`/accueil`, et `/` pour une première visite) : ce que
 * fait WordMobile, une vidéo par sujet, puis « Commencer » ou « Se connecter ».
 * Les vidéos sont filmées sur le vrai éditeur par apps/editor/scripts/videos (docs/54).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ApiClient } from "../api/client";
import { Auth, readAuthConfig, type SessionInfo } from "../auth/session";
import { draftName } from "../model/draft";
import { TEMPLATES } from "../model/templates";
import { Brand, UiIcon as Icon } from "./Brand";
import { CloudPanel } from "./CloudPanel";
import { FirstExample } from "./FirstExample";
import { ModelArt } from "./ModelArt";
import { SHOWN, Thumb } from "./StartPage";
import "./home.css";

/** Une vidéo : son fichier dans public/videos, sa durée en secondes. */
export const VIDEOS = [
  { id: "visite", title: "Tout voir en une minute", detail: "De l'idée à l'application.", seconds: 59 },
  { id: "creer", title: "Créer son application", detail: "Le langage, le modèle, et c'est parti.", seconds: 17 },
  { id: "modifier", title: "Changer une page", detail: "Les textes et les couleurs, directement.", seconds: 21 },
  { id: "ajouter", title: "Ajouter ce qui manque", detail: "Un graphique, un bouton, une page.", seconds: 16 },
  { id: "photos", title: "Mettre ses propres photos", detail: "Importez-les, puis choisissez où va chacune.", seconds: 33 },
  { id: "idees", title: "Animer et changer de style", detail: "Un clic dans « Idées », et c'est fait.", seconds: 33 },
  { id: "ia", title: "Demander à Claude ou ChatGPT", detail: "Avec l'abonnement que vous avez déjà.", seconds: 21 },
  { id: "claude", title: "Travailler avec Claude", detail: "De l'exemple choisi à l'écran qui change.", seconds: 74 },
  { id: "tester", title: "Essayer l'application", detail: "Comme sur un vrai téléphone.", seconds: 16 },
  { id: "code", title: "Récupérer le code", detail: "Le projet complet, puis la mise en ligne.", seconds: 21 },
];

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

const GAINS = [
  { icon: "spark", title: "Vous dessinez, le code s'écrit", text: "Chaque bouton posé sur l'écran est ajouté au même moment dans le code de l'application." },
  { icon: "phone", title: "iPhone et Android", text: "Le projet complet en React Native, Flutter, SwiftUI ou Jetpack Compose. Il est à vous." },
  { icon: "flow", title: "Des pages qui marchent", text: "Le panier, la recherche, les filtres et les formulaires s'essaient avant d'écrire la moindre ligne." },
  { icon: "project", title: "Une vraie base de données", text: "Articles, comptes et commandes : WordMobile prépare le serveur et vous guide pour la mise en ligne." },
] as const;

const QUESTIONS = [
  { q: "Faut-il savoir programmer ?", a: "Non. Vous choisissez un modèle, puis vous changez les textes, les couleurs et les pages à l'écran. Pour publier sur l'App Store ou Google Play, les étapes sont plus techniques : la page Exporter vous aide." },
  { q: "Quel langage choisir ?", a: "Si vous hésitez, touchez « Je ne sais pas ». Vous pourrez changer plus tard, votre dessin reste le même." },
  { q: "Comment marche l'intelligence artificielle ?", a: "Vous reliez WordMobile à votre compte Claude ou ChatGPT, une seule fois. Vous écrivez votre demande là-bas, et vos écrans changent ici. Votre abonnement doit accepter les connecteurs." },
  { q: "Où est gardé mon travail ?", a: "Dans ce navigateur, sans compte. Connectez-vous pour le garder en ligne et le retrouver sur vos autres appareils." },
];

export function HomePage({ auth: authProp, apiUrl = import.meta.env.VITE_API_URL || "http://127.0.0.1:8080" }: { auth?: Auth; apiUrl?: string }) {
  const auth = useMemo(() => authProp ?? new Auth(readAuthConfig()), [authProp]);
  const api = useMemo(() => new ApiClient(apiUrl, () => auth.accessToken()), [apiUrl, auth]);
  const [session, setSession] = useState<SessionInfo | null>(auth.session);
  const [signingIn, setSigningIn] = useState(false);
  const draft = useMemo(draftName, []);

  useEffect(() => {
    document.title = "WordMobile, créez votre application mobile";
    const off = auth.subscribe(setSession);
    // Le client de connexion ne se charge que si quelqu'un s'est déjà connecté ici.
    if (Object.keys(localStorage).some((k) => k.startsWith("sb-"))) auth.restore().catch(() => undefined);
    return off;
  }, [auth]);

  const begin = draft ? (
    <>
      <a className="home-button light" href="/">
        Reprendre « {draft} »
      </a>
      <a className="home-button ghost" href="/langage">
        Nouvelle application
      </a>
    </>
  ) : (
    <a className="home-button light" href="/langage">
      Créer mon application
    </a>
  );

  return (
    <div className="home">
      <header className="home-bar">
        <a href="/accueil" aria-label="WordMobile, accueil">
          <Brand />
        </a>
        <nav aria-label="Sur cette page">
          <a href="#videos">Vidéos</a>
          <a href="#modeles">Modèles</a>
          <a href="#questions">Questions</a>
        </nav>
        {session ? (
          <a className="home-button ink" href="/espace">
            Mon espace
          </a>
        ) : (
          <button type="button" className="home-button ink" onClick={() => setSigningIn(true)}>
            Se connecter
          </button>
        )}
      </header>

      <main>
        <section className="home-hero">
          <div className="home-hero-text">
            <h1>Dessinez votre application. Le vrai code s'écrit tout seul.</h1>
            <p>Choisissez un modèle, changez ce que vous voulez, essayez-le tout de suite. Vous repartez avec une vraie application pour iPhone et Android.</p>
            <div className="home-actions">
              {begin}
              <a className="home-button ghost" href="#videos">
                <Icon name="play" /> Voir comment ça marche
              </a>
            </div>
          </div>
          <div className="home-phones" aria-hidden="true">
            {SHOWN.map(({ design, screen }) => (
              <Thumb key={design.project} design={design} screen={screen} width={206} />
            ))}
          </div>
        </section>

        <Videos />

        <section className="home-part" aria-labelledby="gains">
          <h2 id="gains">Ce que vous obtenez</h2>
          <ul className="home-gains">
            {GAINS.map((g) => (
              <li key={g.title}>
                <span className="home-icon">
                  <Icon name={g.icon} />
                </span>
                <h3>{g.title}</h3>
                <p>{g.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="home-part" id="modeles" aria-labelledby="titre-modeles">
          <h2 id="titre-modeles">{TEMPLATES.length} modèles pour partir vite</h2>
          <p className="home-lead">Toutes leurs pages sont déjà dessinées et reliées entre elles. Vous pouvez aussi partir d'une page blanche.</p>
          <ul className="home-models">
            {TEMPLATES.map((t) => (
              <li key={t.id}>
                <ModelArt id={t.id} width={62} />
                <strong>{t.name}</strong>
              </li>
            ))}
          </ul>
        </section>

        <section className="home-part" aria-labelledby="visite">
          <div className="start-visit">
            <div className="start-visit-head">
              <div>
                <h2 id="visite">Première visite ?</h2>
                <p>Suivez la création d'une boutique, du modèle au panier. Touchez les étapes.</p>
              </div>
              <a className="home-button light" href="/scenario">
                Découvrir le scénario
              </a>
            </div>
            <FirstExample />
          </div>
        </section>

        <section className="home-part" id="questions" aria-labelledby="titre-questions">
          <h2 id="titre-questions">Vos questions</h2>
          <div className="home-questions">
            {QUESTIONS.map(({ q, a }) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="home-end">
          <h2>Et votre application, elle fait quoi ?</h2>
          <div className="home-actions">{begin}</div>
        </section>
      </main>
      <footer className="home-foot">
        <a href="/confidentialite">Confidentialité</a>
      </footer>

      {signingIn && !session ? <CloudPanel auth={auth} api={api} session={null} link={null} returnTo={`${window.location.origin}/espace`} onOpen={() => undefined} onClose={() => setSigningIn(false)} /> : null}
    </div>
  );
}

/** Un lecteur et la liste des sujets ; rien ne se télécharge avant de choisir. */
function Videos() {
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const player = useRef<HTMLDivElement>(null);
  const video = VIDEOS[at];
  const play = (i: number) => {
    setAt(i);
    setPlaying(true);
    player.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  };
  return (
    <section className="home-part" id="videos" aria-labelledby="titre-videos">
      <h2 id="titre-videos">Voyez comment ça marche</h2>
      <p className="home-lead">Des vidéos courtes, une par sujet. Une petite musique les accompagne.</p>
      <div className="home-videos">
        <div className="home-player" ref={player}>
          {playing ? (
            <video key={video.id} src={`/videos/${video.id}.mp4`} poster={`/videos/${video.id}.jpg`} aria-label={video.title} controls autoPlay playsInline />
          ) : (
            <button type="button" onClick={() => setPlaying(true)} aria-label={`Lire la vidéo : ${video.title}`}>
              <img src={`/videos/${video.id}.jpg`} alt="" width={1280} height={800} />
              <span className="home-play">
                <Icon name="play" />
              </span>
            </button>
          )}
        </div>
        <ol className="home-topics">
          {VIDEOS.map((v, i) => (
            <li key={v.id}>
              <button type="button" aria-current={i === at ? "true" : undefined} onClick={() => play(i)}>
                <span>
                  <strong>{v.title}</strong>
                  <span>{v.detail}</span>
                </span>
                <span className="home-time">{clock(v.seconds)}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
