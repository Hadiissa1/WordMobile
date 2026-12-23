-- Étape 11 : aperçu du design sur un vrai téléphone.
--
-- L'éditeur ouvre un aperçu et affiche un QR code. Le lien contient un secret
-- (`wmp_...`) qui ne permet que de **lire** cet aperçu, sans compte, pendant
-- deux heures au plus. Seule son empreinte est gardée. L'éditeur envoie ici le
-- design en cours, même pas encore enregistré ; le design du projet, lui,
-- n'est pas touché.
--
-- Un seul aperçu par personne et par projet : en ouvrir un nouveau coupe
-- l'ancien lien.

CREATE TABLE phone_previews (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    token_hash   bytea NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
    user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    -- Jeton d'API qui a ouvert l'aperçu (NULL : connexion OIDC). S'il est
    -- révoqué, le lien ne marche plus.
    api_token_id uuid REFERENCES api_tokens (id) ON DELETE CASCADE,
    project_id   uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    document     jsonb NOT NULL CHECK (jsonb_typeof(document) = 'object'),
    -- Écran ouvert dans l'éditeur, et thème affiché.
    screen_id    text NOT NULL CHECK (char_length(screen_id) BETWEEN 1 AND 20000),
    theme        text NOT NULL CHECK (theme IN ('light', 'dark')),
    -- Augmente à chaque envoi : le téléphone ne recharge que s'il a changé.
    revision     bigint NOT NULL DEFAULT 1 CHECK (revision >= 1),
    -- Dernière lecture par un téléphone.
    seen_at      timestamptz,
    created_at   timestamptz NOT NULL DEFAULT now(),
    expires_at   timestamptz NOT NULL,
    UNIQUE (user_id, project_id),
    CHECK (expires_at > created_at AND expires_at <= created_at + interval '24 hours')
);
CREATE INDEX phone_previews_project_idx ON phone_previews (project_id);
CREATE INDEX phone_previews_expires_idx ON phone_previews (expires_at);

-- Lecture par le téléphone, qui n'a pas de compte : l'aperçu se retrouve par
-- l'empreinte du secret. `document` est NULL si le téléphone a déjà la
-- révision `known`. Rien n'est renvoyé si le lien est inconnu ou expiré, ou si
-- la personne qui l'a ouvert n'a plus le droit de modifier le projet.
CREATE FUNCTION wm_phone_preview(hash bytea, known bigint)
RETURNS TABLE (revision bigint, document jsonb, screen_id text, theme text, expires_at timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
#variable_conflict use_column
DECLARE
    v uuid;
BEGIN
    SELECT p.id INTO v
      FROM phone_previews p
      JOIN users u ON u.id = p.user_id AND u.disabled_at IS NULL
      JOIN projects pr ON pr.id = p.project_id
      JOIN memberships m ON m.org_id = pr.org_id AND m.user_id = p.user_id
                        AND m.role IN ('owner', 'editor')
      LEFT JOIN api_tokens a ON a.id = p.api_token_id
     WHERE p.token_hash = hash AND p.expires_at > now()
       AND CASE WHEN p.api_token_id IS NULL
                THEN u.sessions_revoked_at IS NULL OR u.sessions_revoked_at < p.created_at
                ELSE a.revoked_at IS NULL AND a.expires_at > now() END;
    IF v IS NULL THEN
        RETURN;
    END IF;
    -- Au plus une écriture toutes les 5 secondes.
    UPDATE phone_previews p SET seen_at = now()
     WHERE p.id = v AND (p.seen_at IS NULL OR p.seen_at < now() - interval '5 seconds');
    RETURN QUERY
        SELECT p.revision, CASE WHEN p.revision IS DISTINCT FROM known THEN p.document END,
               p.screen_id, p.theme, p.expires_at
          FROM phone_previews p WHERE p.id = v;
END
$$;

-- Efface les aperçus expirés de tout le monde : un brouillon ne reste pas dans
-- la base après la fin de son lien. Ne renvoie rien, donc ne révèle rien.
CREATE FUNCTION wm_purge_phone_previews() RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$ DELETE FROM phone_previews WHERE expires_at <= now() $$;

ALTER TABLE phone_previews ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON phone_previews TO wordmobile_app;

-- Chacun ses aperçus, et seulement pour un projet qu'on peut modifier.
CREATE POLICY phone_previews_read ON phone_previews FOR SELECT TO wordmobile_app
    USING (user_id = wm_current_user());
CREATE POLICY phone_previews_insert ON phone_previews FOR INSERT TO wordmobile_app
    WITH CHECK (user_id = wm_current_user()
                AND wm_has_role(wm_project_org(project_id), 'editor'));
CREATE POLICY phone_previews_update ON phone_previews FOR UPDATE TO wordmobile_app
    USING (user_id = wm_current_user())
    WITH CHECK (user_id = wm_current_user()
                AND wm_has_role(wm_project_org(project_id), 'editor'));
CREATE POLICY phone_previews_delete ON phone_previews FOR DELETE TO wordmobile_app
    USING (user_id = wm_current_user());

SELECT wm_close_public_api();
