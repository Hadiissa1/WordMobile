/**
 * Le lien d'invitation : `/espace#invitation=wmi_…`. Le secret est après le
 * `#`, que le navigateur n'envoie à aucun serveur. Il est gardé dans ce
 * navigateur le temps de se connecter, car la connexion fait quitter la page.
 */
const KEY = "wordmobile.invitation";
const TOKEN = /^wmi_[A-Za-z0-9_-]{43}$/;
/** Durée d'une invitation sur le serveur. */
export const INVITATION_DAYS = 7;

export const invitationLink = (token: string, example = false, origin = window.location.origin) => `${origin}/espace${example ? "?exemple" : ""}#invitation=${token}`;

/** L'invitation de l'adresse (retirée aussitôt), sinon celle gardée ici. L'espace d'exemple ne garde rien. */
export function takeInvitation(example = false): string | null {
  const token = /^#invitation=(.+)$/.exec(window.location.hash)?.[1];
  if (token !== undefined) {
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    if (example || !TOKEN.test(token)) return token;
    try {
      localStorage.setItem(KEY, JSON.stringify({ token, at: Date.now() }));
    } catch {
      // Stockage refusé : l'invitation vaut pour cette page seulement.
    }
    return token;
  }
  if (example) return null;
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (typeof kept?.token === "string" && TOKEN.test(kept.token) && Date.now() - kept.at < INVITATION_DAYS * 86_400_000) return kept.token;
    localStorage.removeItem(KEY);
  } catch {
    // Illisible ou refusé : pas d'invitation.
  }
  return null;
}

export function forgetInvitation(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Rien n'était gardé.
  }
}
