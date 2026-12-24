-- Étape 20 : contrat de design. Un écran validé a une image de référence ;
-- Claude Code la compare à l'écran réel avant de rendre son travail.
--
-- La référence est une copie de la capture reçue (0007) au moment où une
-- personne a validé l'écran dans l'éditeur. Aucun outil MCP n'écrit ici :
-- Claude Code ne peut pas valider son propre travail.

CREATE TABLE screen_contracts (
    project_id       uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    screen_id        text NOT NULL CHECK (char_length(screen_id) BETWEEN 1 AND 64),
    theme            text NOT NULL CHECK (theme IN ('light', 'dark')),
    png              bytea NOT NULL CHECK (octet_length(png) BETWEEN 1 AND 4194304),
    sha256           bytea NOT NULL CHECK (octet_length(sha256) = 32),
    width            int NOT NULL CHECK (width BETWEEN 1 AND 4096),
    height           int NOT NULL CHECK (height BETWEEN 1 AND 4096),
    -- Zones qui changent toujours (heure, photo) : [{x, y, w, h}], en pixels.
    ignore           jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(ignore) = 'array'),
    -- Empreinte de l'écran du design au moment de la validation : si elle
    -- change, l'écran réel doit changer aussi, et la référence est à revoir.
    design_print     bytea NOT NULL CHECK (octet_length(design_print) = 32),
    -- Capture d'où vient la référence : une plus récente est à comparer.
    capture_at       timestamptz NOT NULL,
    validated_by     uuid REFERENCES users (id) ON DELETE SET NULL,
    validated_at     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (project_id, screen_id, theme)
);
ALTER TABLE screen_contracts ALTER COLUMN png SET STORAGE EXTERNAL;

-- Liens de téléchargement : lecture du contrat d'un seul projet, quelques
-- minutes. Seule l'empreinte du secret est gardée.
CREATE TABLE contract_links (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    token_hash    bytea NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
    user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    api_token_id  uuid REFERENCES api_tokens (id) ON DELETE CASCADE,
    project_id    uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    created_at    timestamptz NOT NULL DEFAULT now(),
    expires_at    timestamptz NOT NULL,
    CHECK (expires_at > created_at AND expires_at <= created_at + interval '1 hour')
);
CREATE INDEX contract_links_user_idx ON contract_links (user_id, created_at DESC);
CREATE INDEX contract_links_project_idx ON contract_links (project_id);

-- Retrouve un lien par son empreinte, avant de savoir qui appelle. Mêmes
-- refus que `wm_capture_ticket` : expiré, compte désactivé, accès révoqué.
CREATE FUNCTION wm_contract_link(hash bytea)
RETURNS TABLE (user_id uuid, api_token_id uuid, project_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT l.user_id, l.api_token_id, l.project_id
      FROM contract_links l
      JOIN users u ON u.id = l.user_id
     WHERE l.token_hash = hash
       AND l.expires_at > now()
       AND u.disabled_at IS NULL
       AND (l.api_token_id IS NOT NULL
            OR u.sessions_revoked_at IS NULL OR u.sessions_revoked_at < l.created_at)
       AND (l.api_token_id IS NULL
            OR EXISTS (SELECT 1 FROM api_tokens a
                        WHERE a.id = l.api_token_id AND a.revoked_at IS NULL AND a.expires_at > now()))
$$;

ALTER TABLE screen_contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE contract_links ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE,
      UPDATE (png, sha256, width, height, ignore, design_print, capture_at, validated_by, validated_at)
   ON screen_contracts TO wordmobile_app;
GRANT SELECT, INSERT, DELETE ON contract_links TO wordmobile_app;

CREATE POLICY screen_contracts_read ON screen_contracts FOR SELECT TO wordmobile_app
    USING (wm_has_role(wm_project_org(project_id), 'viewer'));
CREATE POLICY screen_contracts_insert ON screen_contracts FOR INSERT TO wordmobile_app
    WITH CHECK (wm_has_role(wm_project_org(project_id), 'editor')
                AND validated_by = wm_current_user());
CREATE POLICY screen_contracts_update ON screen_contracts FOR UPDATE TO wordmobile_app
    USING (wm_has_role(wm_project_org(project_id), 'editor'))
    WITH CHECK (wm_has_role(wm_project_org(project_id), 'editor'));
CREATE POLICY screen_contracts_delete ON screen_contracts FOR DELETE TO wordmobile_app
    USING (wm_has_role(wm_project_org(project_id), 'editor'));

CREATE POLICY contract_links_own ON contract_links FOR SELECT TO wordmobile_app
    USING (user_id = wm_current_user());
CREATE POLICY contract_links_insert ON contract_links FOR INSERT TO wordmobile_app
    WITH CHECK (user_id = wm_current_user()
                AND wm_has_role(wm_project_org(project_id), 'viewer'));
CREATE POLICY contract_links_delete ON contract_links FOR DELETE TO wordmobile_app
    USING (user_id = wm_current_user());

SELECT wm_close_public_api();
