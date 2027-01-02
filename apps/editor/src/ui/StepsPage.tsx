/**
 * « Pas à pas » (`/pas-a-pas`) : toutes les vidéos d'explication, rangées par
 * parties. `?video=photos` ouvre une vidéo, `#dessiner` mène à une partie.
 */
import { useEffect, useRef, useState } from "react";
import { draftName } from "../model/draft";
import { CHAPTERS, isVideo, timeOf, TOUR, type Video } from "../model/videos";
import { Brand, UiIcon as Icon } from "./Brand";
import { Film } from "./Film";
import "./home.css";
import "./steps.css";

const asked = () => {
  const id = new URLSearchParams(window.location.search).get("video");
  return isVideo(id) ? id : null;
};

export function StepsPage() {
  const [film, setFilm] = useState<Video["id"] | null>(asked);
  const [here, setHere] = useState(CHAPTERS[0].id);
  const page = useRef<HTMLDivElement>(null);
  const [draft] = useState(draftName);

  // L'adresse suit la vidéo ouverte : on peut l'envoyer à quelqu'un.
  const show = (id: Video["id"] | null) => {
    setFilm(id);
    window.history.replaceState(null, "", id ? `?video=${id}` : window.location.pathname);
  };

  useEffect(() => {
    document.title = "WordMobile, pas à pas";
    const wanted = CHAPTERS.find((c) => `#${c.id}` === window.location.hash);
    if (wanted) document.getElementById(wanted.id)?.scrollIntoView?.({ behavior: "instant" });
  }, []);

  /** La partie qui est sous la barre. */
  const follow = () => {
    const parts = CHAPTERS.filter((c) => (document.getElementById(c.id)?.getBoundingClientRect().top ?? Infinity) < window.innerHeight * 0.4);
    const el = page.current!;
    const end = el.scrollTop + el.clientHeight >= el.scrollHeight - 4;
    setHere((end ? CHAPTERS.at(-1) : (parts.at(-1) ?? CHAPTERS[0]))!.id);
  };

  const start = (
    <a className="home-button light" href={draft ? "/" : "/langage"}>
      {draft ? `Reprendre « ${draft} »` : "Créer mon application"}
    </a>
  );

  return (
    <div className="home steps" ref={page} onScroll={follow}>
      <header className="home-bar">
        <a href="/accueil" aria-label="WordMobile, accueil">
          <Brand />
        </a>
        <a className="home-button ink" href={draft ? "/" : "/langage"}>
          {draft ? "Reprendre" : "Commencer"}
        </a>
      </header>

      <main>
        <section className="steps-hero">
          <h1>WordMobile, pas à pas.</h1>
          <p>Des vidéos courtes, une par geste. Regardez, touchez une étape pour la revoir, puis essayez.</p>
          <button type="button" className="steps-film" onClick={() => show(TOUR.id)} aria-label={`Lire la vidéo : ${TOUR.title}, ${timeOf(TOUR.id)}`}>
            <img src={`/videos/${TOUR.id}.jpg`} alt="" width={1280} height={800} />
            <span className="steps-film-label">
              <span className="home-play">
                <Icon name="play" />
              </span>
              <span>
                <strong>{TOUR.title}</strong>
                <span>{timeOf(TOUR.id)}</span>
              </span>
            </span>
          </button>
        </section>

        <nav className="steps-nav" aria-label="Les parties">
          {CHAPTERS.map((c) => (
            <a key={c.id} href={`#${c.id}`} aria-current={here === c.id ? "true" : undefined}>
              {c.name}
            </a>
          ))}
        </nav>

        {CHAPTERS.map((c) => (
          <section key={c.id} id={c.id} className="home-part" aria-labelledby={`titre-${c.id}`}>
            <h2 id={`titre-${c.id}`}>{c.title}</h2>
            <p className="home-lead">{c.lead}</p>
            <ul className="steps-cards">
              {c.videos.map((v) => (
                <li key={v.id}>
                  <button type="button" onClick={() => show(v.id)}>
                    <span className="steps-picture">
                      <img src={`/videos/${v.id}.jpg`} alt="" width={1280} height={800} loading="lazy" />
                      <span className="watch-play">
                        <Icon name="play" size={20} />
                      </span>
                      <span className="steps-time">{timeOf(v.id)}</span>
                    </span>
                    <span>
                      <strong>{v.title}</strong>
                      <span>{v.detail}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}

        <section className="home-end">
          <h2>À vous de jouer</h2>
          <div className="home-actions">
            {start}
            <a className="home-button ghost" href="/accueil#questions">
              Lire les questions
            </a>
          </div>
        </section>
      </main>
      {film ? <Film id={film} onChange={show} onClose={() => show(null)} /> : null}
    </div>
  );
}
