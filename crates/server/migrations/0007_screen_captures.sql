-- Étape 7 : captures de l'écran réel, pour les comparer au design.
--
-- Une capture par écran et par thème : la dernière envoyée remplace la
-- précédente. L'image est gardée dans PostgreSQL tant que le stockage
-- d'objets (docs/11) n'existe pas ; sa taille et le nombre de captures par
-- projet sont donc bornés.
--
-- Claude Code n'envoie pas l'image dans un appel MCP (elle devrait passer
-- par le modèle). L'outil `push_implementation_screenshot` crée un **billet
-- d'envoi** : un secret à usage unique, valable quelques minutes, qui ne
-- permet que d'envoyer LA capture de CET écran. Seule son empreinte est
-- gardée.

CREATE TABLE screen_captures (
    project_id      uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    -- Id de l'écran dans le design (l'écran peut changer ou disparaître).
    screen_id       text NOT NULL CHECK (char_length(screen_id) BETWEEN 1 AND 64),
    theme           text NOT NULL CHECK (theme IN ('light', 'dark')),
    png             bytea NOT NULL CHECK (octet_length(png) BETWEEN 1 AND 4194304),
    width           int NOT NULL CHECK (width BETWEEN 1 AND 4096),
    height          int NOT NULL CHECK (height BETWEEN 1 AND 4096),
    -- Révision du design au moment où l'envoi a été demandé.
    design_revision bigint NOT NULL CHECK (design_revision >= 1),
    uploaded_by     uuid REFERENCES users (id) ON DELETE SET NULL,
    uploaded_at     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (project_id, screen_id, theme)
);
-- Un PNG est déjà compressé : inutile que PostgreSQL essaie encore.
ALTER TABLE screen_captures ALTER COLUMN png SET STORAGE EXTERNAL;

CREATE TABLE capture_tickets (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    token_hash      bytea NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
    user_id         uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    -- Jeton d'API qui a demandé le billet (NULL : connexion OAuth). S'il est
    -- révoqué, le billet ne marche plus.
    api_token_id    uuid REFERENCES api_tokens (id) ON DELETE CASCADE,
    project_id      uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    screen_id       text NOT NULL CHECK (char_length(screen_id) BETWEEN 1 AND 64),
    theme           text NOT NULL CHECK (theme IN ('light', 'dark')),
    design_revision bigint NOT NULL CHECK (design_revision >= 1),
    created_at      timestamptz NOT NULL DEFAULT now(),
    expires_at      timestamptz NOT NULL,
    CHECK (expires_at > created_at AND expires_at <= created_at + interval '1 hour')
);
CREATE INDEX capture_tickets_user_idx ON capture_tickets (user_id);
CREATE INDEX capture_tickets_project_idx ON capture_tickets (project_id);

-- Retrouve un billet par son empreinte, avant de savoir qui appelle.
-- `consume` : le billet est supprimé (usage unique), dans la transaction qui
-- enregistre la capture ; si elle échoue, le billet reste utilisable.
CREATE FUNCTION wm_capture_ticket(hash bytea, consume boolean)
RETURNS TABLE (user_id uuid, api_token_id uuid, project_id uuid, screen_id text,
               theme text, design_revision bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
#variable_conflict use_column
DECLARE
    t capture_tickets%ROWTYPE;
BEGIN
    IF consume THEN
        DELETE FROM capture_tickets c WHERE c.token_hash = hash RETURNING c.* INTO t;
    ELSE
        SELECT c.* INTO t FROM capture_tickets c WHERE c.token_hash = hash;
    END IF;
    IF t.id IS NULL OR t.expires_at <= now() THEN
        RETURN;
    END IF;
    -- Compte désactivé ou « déconnecté partout » depuis la demande.
    IF NOT EXISTS (
        SELECT 1 FROM users u
         WHERE u.id = t.user_id AND u.disabled_at IS NULL
           AND (t.api_token_id IS NOT NULL
                OR u.sessions_revoked_at IS NULL OR u.sessions_revoked_at < t.created_at)
    ) THEN
        RETURN;
    END IF;
    IF t.api_token_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM api_tokens a
         WHERE a.id = t.api_token_id AND a.revoked_at IS NULL AND a.expires_at > now()
    ) THEN
        RETURN;
    END IF;
    RETURN QUERY SELECT t.user_id, t.api_token_id, t.project_id, t.screen_id,
                        t.theme, t.design_revision;
END
$$;

ALTER TABLE screen_captures ENABLE ROW LEVEL SECURITY;
ALTER TABLE capture_tickets ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE,
      UPDATE (png, width, height, design_revision, uploaded_by, uploaded_at)
   ON screen_captures TO wordmobile_app;
GRANT SELECT, INSERT, DELETE ON capture_tickets TO wordmobile_app;

-- Captures : mêmes règles que le design (lecture par les membres, écriture
-- et retrait par les éditeurs).
CREATE POLICY screen_captures_read ON screen_captures FOR SELECT TO wordmobile_app
    USING (wm_has_role(wm_project_org(project_id), 'viewer'));
CREATE POLICY screen_captures_insert ON screen_captures FOR INSERT TO wordmobile_app
    WITH CHECK (wm_has_role(wm_project_org(project_id), 'editor')
                AND uploaded_by = wm_current_user());
CREATE POLICY screen_captures_update ON screen_captures FOR UPDATE TO wordmobile_app
    USING (wm_has_role(wm_project_org(project_id), 'editor'))
    WITH CHECK (wm_has_role(wm_project_org(project_id), 'editor')
                AND uploaded_by = wm_current_user());
CREATE POLICY screen_captures_delete ON screen_captures FOR DELETE TO wordmobile_app
    USING (wm_has_role(wm_project_org(project_id), 'editor'));

-- Billets : chacun les siens, et seulement pour un projet qu'on peut modifier.
CREATE POLICY capture_tickets_own ON capture_tickets FOR SELECT TO wordmobile_app
    USING (user_id = wm_current_user());
CREATE POLICY capture_tickets_insert ON capture_tickets FOR INSERT TO wordmobile_app
    WITH CHECK (user_id = wm_current_user()
                AND wm_has_role(wm_project_org(project_id), 'editor'));
CREATE POLICY capture_tickets_delete ON capture_tickets FOR DELETE TO wordmobile_app
    USING (user_id = wm_current_user());

SELECT wm_close_public_api();
