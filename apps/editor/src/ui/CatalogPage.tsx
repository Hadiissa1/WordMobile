/**
 * Le catalogue des guides de techno (`/catalogue`, étape 21) : ce que Claude
 * Code reçoit pour chaque techno, et l'ajout d'une techno absente.
 *
 * Un guide d'équipe est affiché comme du texte. Ses liens ont été vérifiés par
 * le serveur (https uniquement), et le sont encore ici.
 */
import { useEffect, useRef, useState } from "react";
import { explain, type ApiClient } from "../api/client";
import { ELEMENT_NAMES, guideFile, guidePrompt, type TargetProfile, type TeamGuide } from "../model/targetCatalog";
import { CODE_TARGETS } from "../codegen";
import { isTested, TARGETS } from "../model/targets";
import { Brand } from "./Brand";
import type { TeamGuides } from "./useTeamGuides";

/** Même limite que le serveur (crates/profiles, MAX_PROFILE_BYTES). */
const MAX_BYTES = 64 * 1024;
const MODEL = "react-native";

interface Entry {
  key: string;
  id: string;
  name: string;
  language: string;
  badge: string;
  tone: "ok" | "team" | "";
  team?: TeamGuide;
}

function save(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function CatalogPage({ api, teams, signedIn, current, onUse, onDone, onConfirm, onOpenCloud, onClose }: {
  api: ApiClient;
  teams: TeamGuides;
  signedIn: boolean;
  /** Techno du projet ouvert. */
  current?: string;
  onUse: (id: string) => void;
  onDone: (text: string, failed?: boolean) => void;
  onConfirm: (message: string, label: string, run: () => void) => void;
  onOpenCloud: () => void;
  onClose: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const entries: Entry[] = [
    ...TARGETS.map((t): Entry => ({ key: t.id, id: t.id, name: t.name, language: t.language, ...(isTested(t.id) ? { badge: "Essayé", tone: "ok" } : { badge: "À essayer", tone: "" }) })),
    ...teams.items.map((team): Entry => ({ key: `${team.org.id}/${team.stored.target}`, id: team.stored.target, name: team.stored.profile.name, language: team.stored.profile.language, badge: team.org.name, tone: "team", team })),
  ];
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const open = entries.find((e) => e.key === picked) ?? entries.find((e) => e.id === current) ?? entries[0];
  const words = plain(search).split(/\s+/).filter(Boolean);
  const shown = entries.filter((e) => words.every((w) => plain(`${e.name} ${e.language} ${e.id} ${e.badge}`).includes(w)));

  return (
    <div className="page" role="region" aria-label="Catalogue des technos">
      <header className="topbar">
        <Brand />
        <div className="cloud">
          <button type="button" onClick={onClose}>
            ← Retour
          </button>
        </div>
      </header>
      <main className="page-main">
        <h1 ref={heading} tabIndex={-1}>
          Un guide pour chaque techno
        </h1>
        <p className="page-lead">Avec chaque écran, Claude Code reçoit le guide de votre techno : quel composant pour chaque élément, et ce qu'il faut éviter.</p>
        <div className="catalog">
          <div className="catalog-list">
            <input type="search" aria-label="Chercher une techno" placeholder="Chercher une techno…" value={search} onChange={(e) => setSearch(e.target.value)} />
            <ul>
              {shown.map((e) => (
                <li key={e.key}>
                  <button type="button" aria-pressed={e.key === open.key} onClick={() => setPicked(e.key)}>
                    <span>
                      <strong>{e.name}</strong>
                      <span className="muted small">{e.language}</span>
                    </span>
                    <span className={`catalog-badge ${e.tone}`}>{e.badge}</span>
                  </button>
                </li>
              ))}
            </ul>
            {shown.length ? null : <p className="muted small">Aucune techno à ce nom. Vous pouvez l'ajouter.</p>}
            <button type="button" className="link" onClick={() => document.getElementById("ajouter-techno")?.focus()}>
              + Ajouter une techno
            </button>
            {teams.error ? <p className="error small" role="alert">Guides de l'équipe illisibles : {teams.error}</p> : null}
          </div>
          <Detail
            key={open.key}
            entry={open}
            used={open.id === current}
            onUse={() => onUse(open.id)}
            onRemove={
              open.team?.org.role === "owner"
                ? () => {
                    const { org, stored } = open.team!;
                    onConfirm(`Retirer le guide « ${stored.profile.name} » ? Claude Code ne le recevra plus dans aucun projet de ${org.name}.`, "Retirer le guide", () => {
                      api.deleteTeamTarget(org.id, stored.target).then(
                        () => {
                          teams.reload();
                          onDone(`Guide « ${stored.profile.name} » retiré.`);
                        },
                        (e) => onDone(explain(e), true),
                      );
                    });
                  }
                : undefined
            }
          />
        </div>
        <AddGuide
          api={api}
          teams={teams}
          signedIn={signedIn}
          onOpenCloud={onOpenCloud}
          onAdded={(key, text) => {
            teams.reload();
            setSearch("");
            setPicked(key);
            onDone(text);
          }}
        />
      </main>
    </div>
  );
}

function Detail({ entry, used, onUse, onRemove }: { entry: Entry; used: boolean; onUse: () => void; onRemove?: () => void }) {
  const [file, setFile] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (entry.team) return;
    let alive = true;
    guideFile(entry.id).then(
      (text) => alive && setFile(text),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [entry.id, entry.team]);
  const guide: TargetProfile | null = entry.team ? entry.team.stored.profile : file ? (JSON.parse(file) as TargetProfile) : null;
  const text = entry.team ? `${JSON.stringify(entry.team.stored.profile, null, 1)}\n` : file;

  return (
    <article className="page-card catalog-detail" aria-label={`Guide ${entry.name}`}>
      <header>
        <div>
          <h2>{entry.name}</h2>
          <p className="muted">
            {entry.language}
            {guide ? ` · guide ${guide.version}` : ""}
          </p>
        </div>
        <div className="catalog-actions">
          <button type="button" className="primary" onClick={onUse} disabled={used}>
            {used ? "Techno du projet" : "Choisir pour mon projet"}
          </button>
          <button type="button" disabled={!text} onClick={() => text && save(`${entry.id}.json`, text)}>
            Télécharger
          </button>
          {onRemove ? (
            <button type="button" className="danger" onClick={onRemove}>
              Retirer
            </button>
          ) : null}
        </div>
      </header>
      <p className="notice small">
        {entry.team
          ? `Ajouté par ${entry.team.org.name}, pour ses projets seulement. WordMobile a vérifié sa forme, pas ses conseils.`
          : entry.tone === "ok"
            ? "Essayé : un écran a été codé avec ce guide dans une application de démonstration qui tourne."
            : "À essayer : écrit d'après la documentation officielle, pas encore utilisé dans une vraie application."}
      </p>
      <p className="small">
        {CODE_TARGETS.some((t) => t.id === entry.id)
          ? "Le code de l'application s'écrit aussi en direct, dans le panneau Code du studio."
          : "Claude Code écrit l'application avec ce guide. Le panneau Code ne l'écrit pas encore en direct."}
      </p>
      {failed ? <p className="error" role="alert">Ce guide n'a pas pu être chargé. Rechargez la page.</p> : null}
      {guide ? (
        <>
          <p className="small">{guide.min_version}</p>
          <h3>Quel composant pour chaque élément</h3>
          <dl className="catalog-map">
            {Object.entries(ELEMENT_NAMES).map(([type, name]) => (
              <div key={type}>
                <dt>{name}</dt>
                <dd>{guide.elements[type]?.use}</dd>
              </div>
            ))}
            <div>
              <dt>Navigation</dt>
              <dd>{guide.navigation.library}</dd>
            </div>
            <div>
              <dt>Animations</dt>
              <dd>{guide.motion.library}</dd>
            </div>
          </dl>
          {guide.limits.length ? (
            <details>
              <summary>Pièges connus ({guide.limits.length})</summary>
              <ul>
                {guide.limits.map((l) => (
                  <li key={l.topic}>
                    <strong>{l.topic}.</strong> {l.workaround}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          {guide.accessibility.length ? (
            <details>
              <summary>Accessibilité ({guide.accessibility.length})</summary>
              <ul>
                {guide.accessibility.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </details>
          ) : null}
          <details>
            <summary>Documentation officielle</summary>
            <ul>
              {guide.docs.filter((d) => d.startsWith("https://")).map((d) => (
                <li key={d}>
                  <a href={d} target="_blank" rel="noopener noreferrer">
                    {d}
                  </a>
                </li>
              ))}
            </ul>
          </details>
        </>
      ) : null}
    </article>
  );
}

function AddGuide({ api, teams, signedIn, onOpenCloud, onAdded }: { api: ApiClient; teams: TeamGuides; signedIn: boolean; onOpenCloud: () => void; onAdded: (key: string, text: string) => void }) {
  const owned = teams.orgs.filter((o) => o.role === "owner");
  const [orgId, setOrgId] = useState<string | null>(null);
  const org = owned.find((o) => o.id === orgId) ?? owned[0];
  const [techno, setTechno] = useState("");
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const prompt = guidePrompt(techno);

  const add = async (file: File) => {
    setError(null);
    if (file.size > MAX_BYTES) return setError("Fichier trop gros : 64 Ko au plus.");
    let profile: { id?: unknown };
    try {
      profile = JSON.parse(await file.text());
    } catch {
      return setError("Ce fichier n'est pas du JSON.");
    }
    if (!profile || typeof profile.id !== "string") return setError("Ce fichier n'est pas un guide : il n'a pas d'id.");
    setBusy(true);
    try {
      const saved = await api.saveTeamTarget(org.id, profile.id, profile);
      onAdded(`${org.id}/${saved.target}`, `Guide « ${saved.profile.name} » ${saved.revision > 1 ? "remplacé" : "ajouté"} pour ${org.name}.`);
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="page-card catalog-add" aria-labelledby="ajouter-techno">
      <h2 id="ajouter-techno" tabIndex={-1}>Votre techno n'est pas là ?</h2>
      <p className="muted">Faites écrire son guide par Claude Code, puis ajoutez-le : il servira dans tous les projets de votre équipe.</p>
      <section className="page-row">
        <div>
          <h2>1. Faire écrire le guide</h2>
          <p>Copiez la demande, et donnez-la à Claude Code avec le guide de React Native comme modèle.</p>
          <input type="text" aria-label="Nom de la techno" placeholder="Nom de la techno, par exemple NativeScript" value={techno} maxLength={60} onChange={(e) => (setTechno(e.target.value), setCopied(null))} />
        </div>
        <div className="catalog-actions">
          <button
            type="button"
            className="primary"
            onClick={() => void (navigator.clipboard ? navigator.clipboard.writeText(prompt) : Promise.reject(new Error("presse-papiers absent"))).then(() => setCopied("yes"), () => setCopied("failed"))}
          >
            {copied === "yes" ? "Demande copiée ✓" : "Copier la demande"}
          </button>
          <button type="button" onClick={() => void guideFile(MODEL).then((text) => save(`${MODEL}.json`, text), () => setError("Le modèle n'a pas pu être chargé."))}>
            Télécharger le modèle
          </button>
        </div>
      </section>
      {copied === "failed" ? <pre>{prompt}</pre> : null}
      <section className="page-row">
        <div>
          <h2>2. L'ajouter à votre équipe</h2>
          <p>
            {!signedIn
              ? "Demande un compte : Claude Code lit le guide en ligne, avec vos écrans."
              : org
                ? "WordMobile vérifie que rien ne manque. Le même id remplace l'ancien guide."
                : "Seul un propriétaire de l'équipe peut ajouter un guide."}
          </p>
          {owned.length > 1 ? (
            <select aria-label="Équipe" value={org.id} onChange={(e) => setOrgId(e.target.value)}>
              {owned.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          ) : null}
        </div>
        {signedIn ? (
          <button type="button" className="primary" disabled={!org || busy} onClick={() => input.current?.click()}>
            {busy ? "Vérification…" : "Ajouter un guide…"}
          </button>
        ) : (
          <button type="button" onClick={onOpenCloud}>
            Se connecter
          </button>
        )}
        <input
          ref={input}
          type="file"
          accept=".json,application/json"
          aria-label="Fichier du guide"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void add(f);
          }}
        />
      </section>
      {error ? <p className="error" role="alert">{error}</p> : null}
    </section>
  );
}
