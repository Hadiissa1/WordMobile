/**
 * Travailler à plusieurs : partager un projet, voir qui y a accès, et répondre
 * à une invitation. Voir docs/59.
 *
 * Les droits se donnent par équipe. Pour ne montrer que le projet choisi,
 * partager un projet privé lui donne sa propre équipe.
 */
import { useCallback, useEffect, useState } from "react";
import { ApiError, explain, type ApiClient, type Invitation, type InvitationLook, type Me, type Member, type Org, type Project, type Role } from "../api/client";
import { INVITATION_DAYS, invitationLink } from "../model/invitation";
import { UiIcon } from "./Brand";
import { Ask, Copy, Dialog, Rename } from "./SpaceDialogs";

/** Ce que chaque rôle permet, en mots simples. */
export const RIGHTS: Record<Role, { name: string; can: string }> = {
  editor: { name: "Peut modifier", can: "Dessiner, changer les écrans et enregistrer." },
  viewer: { name: "Peut regarder", can: "Ouvrir et essayer l'application, sans rien changer." },
  owner: { name: "Propriétaire", can: "Tout, y compris inviter et supprimer." },
};

/** L'équipe personnelle : la première rejointe. Ses projets ne sont qu'à soi. */
export function homeOf(orgs: readonly Org[]): Org | undefined {
  return orgs[0]?.role === "owner" ? orgs[0] : undefined;
}
/** Personne d'autre n'y a accès : partager un de ses projets l'en sort. */
export const isPrivate = (org: Org | undefined, orgs: readonly Org[]) => !!org && org.id === homeOf(orgs)?.id && (org.members ?? 1) === 1;

const listOf = (names: readonly string[]) => names.map((n) => `« ${n} »`).join(", ");
const until = (at: string) => new Date(at).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });

/* ---------- Partager ---------- */

/** `project` : déjà choisi ; `org` : inviter dans cette équipe. Sinon, on choisit le projet. */
export function ShareDialog({ api, example, orgs, projects, project, org, onMoved, onInvited, onClose }: { api: ApiClient; example: boolean; orgs: Org[]; projects: Project[]; project?: Project; org?: Org; onMoved: (project: Project) => Promise<void>; onInvited: () => void; onClose: () => void }) {
  const mine = projects.filter((p) => orgs.find((o) => o.id === p.org_id)?.role === "owner");
  const [chosen, setChosen] = useState(project?.id ?? mine[0]?.id ?? "");
  const [into, setInto] = useState("");
  const [role, setRole] = useState<Role>("editor");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);

  const p = org ? undefined : projects.find((x) => x.id === chosen);
  const team = org ?? orgs.find((o) => o.id === p?.org_id);
  const alone = !org && isPrivate(team, orgs);
  const others = alone ? orgs.filter((o) => o.role === "owner" && o.id !== team?.id) : [];
  const given = projects.filter((x) => x.org_id === team?.id).map((x) => x.name);
  const title = org ? `Inviter dans « ${org.name} »` : project ? `Partager « ${project.name} »` : "Inviter quelqu'un";

  const send = async () => {
    if (!team) return;
    setBusy(true);
    setError(null);
    try {
      let target = team.id;
      if (p && alone) {
        const moved = await api.moveProject(p.id, into || undefined);
        target = moved.org_id;
        await onMoved(moved);
        if (into) return onClose();
      }
      const made = await api.invite(target, role, email.trim() || undefined);
      setLink(invitationLink(made.token, example));
      onInvited();
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  };

  if (link)
    return (
      <Dialog title="Le lien est prêt" onClose={onClose}>
        <p>Envoyez-le à la personne, par message ou par e-mail. Elle se connecte, voit votre invitation et accepte.</p>
        <Copy text={link} label="Copier le lien" />
        <p className="muted">
          Il sert une seule fois et marche {INVITATION_DAYS} jours. Pour inviter plusieurs personnes, faites un lien pour chacune.
        </p>
        <div className="space-actions">
          <button
            type="button"
            onClick={() => {
              setLink(null);
              setEmail("");
            }}
          >
            Un autre lien
          </button>
          {typeof navigator.share === "function" ? (
            <button type="button" onClick={() => void navigator.share({ title: "Invitation WordMobile", url: link }).catch(() => undefined)}>
              Envoyer
            </button>
          ) : null}
          <button type="button" className="primary" data-first onClick={onClose}>
            Terminé
          </button>
        </div>
      </Dialog>
    );

  return (
    <Dialog title={title} onClose={() => !busy && onClose()}>
      <form
        className="space-share"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        {!org && !project ? (
          <label className="field">
            <span className="field-label">Dans quel projet ?</span>
            <select data-first value={chosen} onChange={(e) => setChosen(e.target.value)}>
              {mine.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {others.length ? (
          <label className="field">
            <span className="field-label">Avec qui ?</span>
            <select value={into} onChange={(e) => setInto(e.target.value)}>
              <option value="">Une nouvelle personne</option>
              {others.map((o) => (
                <option key={o.id} value={o.id}>
                  L'équipe « {o.name} »
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {into ? null : (
          <>
            <fieldset className="space-rights">
              <legend className="field-label">Ses droits</legend>
              {(["editor", "viewer"] as const).map((r) => (
                <label key={r}>
                  <input type="radio" name="droits" checked={role === r} onChange={() => setRole(r)} />
                  <span>
                    <strong>{RIGHTS[r].name}</strong>
                    <small>{RIGHTS[r].can}</small>
                  </span>
                </label>
              ))}
            </fieldset>
            <label className="field">
              <span className="field-label">Son adresse e-mail (facultatif)</span>
              <input type="email" autoComplete="off" value={email} maxLength={320} onChange={(e) => setEmail(e.target.value)} />
              <span className="field-hint">Avec une adresse, le lien ne marche que pour elle. WordMobile n'envoie pas d'e-mail : vous donnez le lien vous-même.</span>
            </label>
          </>
        )}
        <p className="notice">
          {into ? `Toute l'équipe verra « ${p?.name} ». Vos autres projets restent privés.` : alone ? `Seul « ${p?.name} » sera partagé. Vos autres projets restent privés.` : given.length ? `Donne accès à ${listOf(given)}.` : "Cette équipe n'a pas encore de projet."}
        </p>
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="space-actions">
          <button type="button" onClick={onClose} disabled={busy}>
            Annuler
          </button>
          <button type="submit" className="primary" disabled={busy || !team}>
            {into ? "Partager" : "Créer le lien"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/* ---------- Page « Équipe » ---------- */

type Say = (text: string, failed?: boolean) => void;

export function TeamPage({ api, me, orgs, projects, onChange, onShare, say }: { api: ApiClient; me: Me | null; orgs: Org[]; projects: Project[]; /** Relit les équipes et les projets. */ onChange: () => Promise<void>; onShare: (org?: Org) => void; say: Say }) {
  const teams = orgs.filter((o) => !isPrivate(o, orgs));
  const canShare = projects.some((p) => orgs.find((o) => o.id === p.org_id)?.role === "owner");
  return (
    <>
      <div className="space-invite">
        <p className="space-lead">Invitez quelqu'un dans un projet et choisissez ce qu'il peut y faire. Vos autres projets restent privés.</p>
        {canShare ? (
          <button type="button" className="primary" onClick={() => onShare()}>
            <UiIcon name="plus" size={18} />
            Inviter quelqu'un
          </button>
        ) : null}
      </div>
      {teams.length ? (
        <ul className="space-teams">
          {teams.map((o) => (
            <TeamCard key={o.id} api={api} org={o} me={me} projects={projects.filter((p) => p.org_id === o.id)} onChange={onChange} onInvite={() => onShare(o)} say={say} />
          ))}
        </ul>
      ) : (
        <div className="space-card space-alone">
          <span className="space-tile" aria-hidden="true">
            <UiIcon name="team" size={24} />
          </span>
          <div>
            <h2>Personne d'autre pour l'instant</h2>
            <p className="muted">{canShare ? "Vos projets ne sont visibles que par vous." : "Enregistrez d'abord un projet en ligne : vous pourrez ensuite le partager."}</p>
          </div>
        </div>
      )}
    </>
  );
}

function TeamCard({ api, org, me, projects, onChange, onInvite, say }: { api: ApiClient; org: Org; me: Me | null; projects: Project[]; onChange: () => Promise<void>; onInvite: () => void; say: Say }) {
  const owner = org.role === "owner";
  const [members, setMembers] = useState<Member[] | null>(null);
  const [waiting, setWaiting] = useState<Invitation[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [asked, setAsked] = useState<{ do: "remove" | "owner"; member: Member } | { do: "leave" | "delete" | "rename" } | null>(null);
  const load = useCallback(async () => {
    try {
      const [people, links] = await Promise.all([api.members(org.id), owner ? api.invitations(org.id) : []]);
      setMembers(people);
      setWaiting(links);
      setError(null);
    } catch (e) {
      setError(explain(e));
    }
  }, [api, org.id, owner]);
  // `org` change après chaque relecture de l'espace : la carte suit.
  useEffect(() => void load(), [load, org]);

  const lastOwner = owner && members?.filter((m) => m.role === "owner").length === 1;
  const setRole = async (m: Member, role: Role) => {
    const changed = await api.changeRole(org.id, m.user_id, role);
    setMembers((all) => all?.map((x) => (x.user_id === m.user_id ? changed : x)) ?? null);
    say(`${m.display_name} : ${RIGHTS[role].name.toLowerCase()}.`);
  };

  return (
    <li className="space-card space-team" aria-label={org.name}>
      <div className="space-team-head">
        <div>
          <h2>{org.name}</h2>
          <p className="muted">{projects.length ? `Accès à ${listOf(projects.map((p) => p.name))}` : "Aucun projet dans cette équipe"}</p>
        </div>
        {owner ? (
          <button type="button" onClick={onInvite} aria-label={`Inviter dans ${org.name}`}>
            <UiIcon name="plus" size={18} />
            Inviter
          </button>
        ) : null}
      </div>
      {error ? (
        <p className="error" role="alert">
          {error}{" "}
          <button type="button" className="link" onClick={() => void load()}>
            Réessayer
          </button>
        </p>
      ) : null}
      {!members && !error ? (
        <p className="muted" role="status">
          Chargement…
        </p>
      ) : null}
      <ul className="space-people">
        {members?.map((m) => {
          const self = m.user_id === me?.id;
          return (
            <li key={m.user_id}>
              <span className="space-avatar" aria-hidden="true">
                {m.display_name.trim().charAt(0).toUpperCase() || "?"}
              </span>
              <span className="space-person">
                {m.display_name}
                {self ? <span className="muted"> (vous)</span> : null}
              </span>
              {owner && !self ? (
                <>
                  <select
                    aria-label={`Droits de ${m.display_name}`}
                    value={m.role}
                    onChange={(e) => {
                      const role = e.target.value as Role;
                      if (role === "owner") setAsked({ do: "owner", member: m });
                      else setRole(m, role).catch((err: unknown) => say(explain(err), true));
                    }}
                  >
                    {(["editor", "viewer", "owner"] as const).map((r) => (
                      <option key={r} value={r}>
                        {RIGHTS[r].name}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="quiet danger" aria-label={`Retirer ${m.display_name}`} onClick={() => setAsked({ do: "remove", member: m })}>
                    Retirer
                  </button>
                </>
              ) : (
                <span className="muted">{RIGHTS[m.role].name}</span>
              )}
            </li>
          );
        })}
        {waiting.map((i) => (
          <li key={i.id} className="waiting">
            <span className="space-avatar" aria-hidden="true">
              <UiIcon name="send" size={17} />
            </span>
            <span className="space-person">
              {i.email ?? "Lien d'invitation"}
              <small className="muted">
                En attente, jusqu'au {until(i.expires_at)} · {RIGHTS[i.role].name.toLowerCase()}
              </small>
            </span>
            <button
              type="button"
              className="quiet danger"
              aria-label={`Annuler l'invitation${i.email ? ` de ${i.email}` : ""}`}
              onClick={() =>
                void api.revokeInvitation(org.id, i.id).then(
                  () => {
                    setWaiting((all) => all.filter((x) => x.id !== i.id));
                    say("Le lien ne marche plus.");
                  },
                  (e: unknown) => {
                    say(explain(e), true);
                    void load();
                  },
                )
              }
            >
              Annuler
            </button>
          </li>
        ))}
      </ul>
      {members ? (
        <div className="space-team-foot">
          {owner ? (
            <button type="button" className="quiet" onClick={() => setAsked({ do: "rename" })}>
              Renommer l'équipe
            </button>
          ) : null}
          {owner && !projects.length ? (
            <button type="button" className="quiet danger" onClick={() => setAsked({ do: "delete" })}>
              Supprimer l'équipe
            </button>
          ) : null}
          {lastOwner ? null : (
            <button type="button" className="quiet danger" onClick={() => setAsked({ do: "leave" })}>
              Quitter l'équipe
            </button>
          )}
        </div>
      ) : null}

      {asked?.do === "remove" ? (
        <Ask
          title={`Retirer ${asked.member.display_name} ?`}
          confirm="Retirer"
          onClose={() => setAsked(null)}
          run={async () => {
            await api.removeMember(org.id, asked.member.user_id);
            say(`${asked.member.display_name} n'a plus accès.`);
            setAsked(null);
            await onChange();
          }}
        >
          <p>Cette personne ne verra plus les projets de « {org.name} », tout de suite. Ce qu'elle a déjà fait reste.</p>
        </Ask>
      ) : null}
      {asked?.do === "owner" ? (
        <Ask
          title={`Donner tous les droits à ${asked.member.display_name} ?`}
          confirm="Donner tous les droits"
          onClose={() => setAsked(null)}
          run={async () => {
            await setRole(asked.member, "owner");
            setAsked(null);
          }}
        >
          <p>Cette personne pourra inviter, retirer des gens (vous aussi) et supprimer les projets de l'équipe.</p>
        </Ask>
      ) : null}
      {asked?.do === "leave" ? (
        <Ask
          title={`Quitter « ${org.name} » ?`}
          confirm="Quitter l'équipe"
          onClose={() => setAsked(null)}
          run={async () => {
            if (me) await api.removeMember(org.id, me.id);
            say(`Vous avez quitté « ${org.name} ».`);
            setAsked(null);
            await onChange();
          }}
        >
          <p>Vous ne verrez plus ses projets. Pour revenir, il faudra une nouvelle invitation.</p>
        </Ask>
      ) : null}
      {asked?.do === "delete" ? (
        <Ask
          title={`Supprimer l'équipe « ${org.name} » ?`}
          confirm="Supprimer l'équipe"
          onClose={() => setAsked(null)}
          run={async () => {
            // Supprimer une équipe efface ses projets : on vérifie qu'il n'en est pas arrivé un.
            if ((await api.projects(org.id)).items.length) throw new Error("Un projet vient d'arriver dans cette équipe : elle n'a pas été supprimée.");
            await api.deleteOrg(org.id);
            say(`L'équipe « ${org.name} » est supprimée.`);
            setAsked(null);
            await onChange();
          }}
        >
          <p>Elle n'a plus de projet. Ses invitations en attente ne marcheront plus.</p>
        </Ask>
      ) : null}
      {asked?.do === "rename" ? (
        <Rename
          what="l'équipe"
          name={org.name}
          onClose={() => setAsked(null)}
          onSave={async (name) => {
            await api.renameOrg(org.id, name);
            setAsked(null);
            await onChange();
          }}
        />
      ) : null}
    </li>
  );
}

/* ---------- Répondre à une invitation ---------- */

export function InvitationCard({ api, token, onJoined, onClose, onSignOut }: { api: ApiClient; token: string; onJoined: (look: InvitationLook) => Promise<void>; onClose: () => void; /** Pour revenir avec le bon compte. */ onSignOut: () => void }) {
  const [look, setLook] = useState<InvitationLook | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let alive = true;
    setError(null);
    setLook(null);
    api.lookInvitation(token).then(
      (l) => alive && setLook(l),
      (e: unknown) => alive && setError(e),
    );
    return () => {
      alive = false;
    };
  }, [api, token, round]);

  if (error) {
    const code = error instanceof ApiError ? error.code : "";
    return (
      <section className="space-card space-welcome" role="alert">
        <h2>L'invitation n'a pas pu s'ouvrir</h2>
        <p>
          {explain(error)} {code === "invalid_invitation" ? "Demandez-en un nouveau à la personne qui vous l'a envoyé." : code === "email_mismatch" ? "Reconnectez-vous avec l'adresse à laquelle elle a été faite." : ""}
        </p>
        <div className="space-actions">
          <button type="button" onClick={onClose}>
            Fermer
          </button>
          {code === "email_mismatch" ? (
            <button type="button" className="primary" onClick={onSignOut}>
              Changer de compte
            </button>
          ) : code === "invalid_invitation" ? null : (
            <button type="button" className="primary" onClick={() => setRound((n) => n + 1)}>
              Réessayer
            </button>
          )}
        </div>
      </section>
    );
  }
  if (!look)
    return (
      <section className="space-card space-welcome">
        <p className="muted" role="status">
          Ouverture de l'invitation…
        </p>
      </section>
    );
  const more = look.project_count - look.projects.length;
  const what = look.projects.length ? `${listOf(look.projects)}${more > 0 ? ` et ${more} de plus` : ""}` : `l'équipe « ${look.team} »`;
  return (
    <section className="space-card space-welcome" aria-label="Invitation">
      <span className="space-tile" aria-hidden="true">
        <UiIcon name="team" size={24} />
      </span>
      <h2>{look.already_member ? `Vous êtes déjà dans l'équipe « ${look.team} »` : `${look.invited_by ?? "Quelqu'un"} vous invite`}</h2>
      {look.already_member ? (
        <p>Vous y retrouvez {what}.</p>
      ) : (
        <p>
          Pour travailler sur {what}. <strong>{RIGHTS[look.role].name}</strong> : {RIGHTS[look.role].can.charAt(0).toLowerCase() + RIGHTS[look.role].can.slice(1)}
        </p>
      )}
      <div className="space-actions">
        <button type="button" onClick={onClose} disabled={busy}>
          {look.already_member ? "Fermer" : "Non merci"}
        </button>
        {look.already_member ? null : (
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              api
                .acceptInvitation(token)
                .then(() => onJoined(look))
                .catch(setError)
                .finally(() => setBusy(false));
            }}
          >
            Rejoindre
          </button>
        )}
      </div>
    </section>
  );
}
