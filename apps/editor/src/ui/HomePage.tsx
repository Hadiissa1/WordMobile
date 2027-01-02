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
import { CHAPTERS, timeOf, TOUR, type Video } from "../model/videos";
import { Brand, UiIcon as Icon, type UiIconName } from "./Brand";
import { CloudPanel } from "./CloudPanel";
import { Film, Watch } from "./Film";
import { FirstExample } from "./FirstExample";
import { ModelArt } from "./ModelArt";
import { SHOWN, Thumb } from "./StartPage";
import "./home.css";

/** Une vidéo à proposer à cet endroit. */
interface Shown {
  id: Video["id"];
  label: string;
}

const GAINS: { icon: UiIconName; title: string; text: string; video: Shown }[] = [
  { icon: "spark", title: "Vous dessinez, le code s'écrit", text: "Chaque bouton posé sur l'écran est ajouté au même moment dans le code de l'application.", video: { id: "code", label: "Voir le code s'écrire" } },
  { icon: "phone", title: "iPhone et Android", text: "Le projet complet en React Native, Flutter, SwiftUI ou Jetpack Compose. Il est à vous.", video: { id: "creer", label: "Voir par où commencer" } },
  { icon: "flow", title: "Des pages qui marchent", text: "Le panier, la recherche, les filtres et les formulaires s'essaient avant d'écrire la moindre ligne.", video: { id: "tester", label: "Voir l'essai" } },
  { icon: "project", title: "Une vraie base de données", text: "Articles, comptes et commandes : WordMobile prépare le serveur et vous guide pour la mise en ligne.", video: { id: "ligne", label: "Voir la mise en ligne" } },
];

const QUESTIONS: { q: string; a: string; video: Shown }[] = [
  { q: "Faut-il savoir programmer ?", a: "Non. Vous choisissez un modèle, puis vous changez les textes, les couleurs et les pages à l'écran. Pour publier sur l'App Store ou Google Play, les étapes sont plus techniques : la page Exporter vous aide.", video: { id: "modifier", label: "Voir comment on change une page" } },
  { q: "Quel langage choisir ?", a: "Si vous hésitez, touchez « Je ne sais pas ». Vous pourrez changer plus tard, votre dessin reste le même.", video: { id: "creer", label: "Voir le choix du langage" } },
  { q: "Comment marche l'intelligence artificielle ?", a: "Vous reliez WordMobile à votre compte Claude ou ChatGPT, une seule fois. Vous écrivez votre demande là-bas, et vos écrans changent ici. Votre abonnement doit accepter les connecteurs.", video: { id: "claude", label: "Voir comment relier Claude" } },
  { q: "Où est gardé mon travail ?", a: "Dans ce navigateur, sans compte. Connectez-vous pour le garder en ligne et le retrouver sur vos autres appareils.", video: { id: "connexion", label: "Voir la connexion" } },
];

export function HomePage({ auth: authProp, apiUrl = import.meta.env.VITE_API_URL || "http://127.0.0.1:8080" }: { auth?: Auth; apiUrl?: string }) {
  const auth = useMemo(() => authProp ?? new Auth(readAuthConfig()), [authProp]);
  const api = useMemo(() => new ApiClient(apiUrl, () => auth.accessToken()), [apiUrl, auth]);
  const [session, setSession] = useState<SessionInfo | null>(auth.session);
  const [signingIn, setSigningIn] = useState(false);
  const draft = useMemo(draftName, []);
  const [film, setFilm] = useState<Video["id"] | null>(null);
  const watch = (v: Shown) => <Watch id={v.id} label={v.label} onWatch={() => setFilm(v.id)} />;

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
          <a href="/pas-a-pas">Pas à pas</a>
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
                {watch(g.video)}
              </li>
            ))}
          </ul>
        </section>

        <section className="home-part" id="modeles" aria-labelledby="titre-modeles">
          <h2 id="titre-modeles">{TEMPLATES.length} modèles pour partir vite</h2>
          <p className="home-lead">Toutes leurs pages sont déjà dessinées et reliées entre elles. Vous pouvez aussi partir d'une page blanche.</p>
          {watch({ id: "creer", label: "Voir comment choisir un modèle" })}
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
            {QUESTIONS.map(({ q, a, video }) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
                {watch(video)}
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
        <a href="/pas-a-pas">Pas à pas, en vidéo</a>
        <a href="/confidentialite">Confidentialité</a>
      </footer>

      {film ? <Film id={film} onChange={setFilm} onClose={() => setFilm(null)} /> : null}
      {signingIn && !session ? <CloudPanel auth={auth} api={api} session={null} link={null} returnTo={`${window.location.origin}/espace`} onOpen={() => undefined} onClose={() => setSigningIn(false)} /> : null}
    </div>
  );
}

/** Un bouton par partie, ses vidéos à côté du lecteur ; rien ne se télécharge avant de choisir. */
function Videos() {
  const [part, setPart] = useState(CHAPTERS[0]);
  const [video, setVideo] = useState<Video>(TOUR);
  const [playing, setPlaying] = useState(false);
  const player = useRef<HTMLDivElement>(null);
  const play = (v: Video) => {
    setVideo(v);
    setPlaying(true);
    player.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  };
  const videos = part === CHAPTERS[0] ? [TOUR, ...part.videos] : part.videos;
  return (
    <section className="home-part" id="videos" aria-labelledby="titre-videos">
      <h2 id="titre-videos">Voyez comment ça marche</h2>
      <p className="home-lead">Choisissez une partie, puis une vidéo. Elles sont courtes, avec une petite musique.</p>
      <div className="home-parts" role="group" aria-label="Les parties">
        {CHAPTERS.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={c === part}
            onClick={() => {
              setPart(c);
              // Une vidéo en cours continue ; sinon, l'image montre la partie choisie.
              if (!playing) setVideo(c === CHAPTERS[0] ? TOUR : c.videos[0]);
            }}
          >
            {c.name}
          </button>
        ))}
      </div>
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
        <div className="home-side">
          <ul className="home-topics">
            {videos.map((v) => (
              <li key={v.id}>
                <button type="button" aria-current={v === video ? "true" : undefined} onClick={() => play(v)}>
                  <span>
                    <strong>{v.title}</strong>
                    <span>{v.detail}</span>
                  </span>
                  <span className="home-time">{timeOf(v.id)}</span>
                </button>
              </li>
            ))}
          </ul>
          <a className="home-all" href="/pas-a-pas">
            Toutes les vidéos, avec les étapes écrites
          </a>
        </div>
      </div>
    </section>
  );
}
