-- Étape 21 : profils de cible ajoutés par une équipe (docs/42), pour une
-- techno que le catalogue de WordMobile n'a pas.
--
-- Un profil dit à Claude Code comment écrire les écrans : il vaut pour tous
-- les projets de l'équipe. Seul un propriétaire l'ajoute, le remplace ou le
-- retire ; les membres le lisent. Il est vérifié par le serveur
-- (crates/profiles) avant d'arriver ici ; la base borne quand même sa taille
-- et sa forme.

CREATE TABLE team_targets (
    org_id      uuid NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
    target      text NOT NULL CHECK (target ~ '^[a-z][a-z0-9-]{1,39}$'),
    profile     jsonb NOT NULL
                CHECK (jsonb_typeof(profile) = 'object' AND pg_column_size(profile) <= 131072),
    revision    bigint NOT NULL DEFAULT 1 CHECK (revision >= 1),
    updated_by  uuid REFERENCES users (id) ON DELETE SET NULL,
    updated_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (org_id, target)
);

ALTER TABLE team_targets ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE (profile, revision, updated_by, updated_at), DELETE
    ON team_targets TO wordmobile_app;

CREATE POLICY team_targets_read ON team_targets FOR SELECT TO wordmobile_app
    USING (wm_has_role(org_id, 'viewer'));
CREATE POLICY team_targets_insert ON team_targets FOR INSERT TO wordmobile_app
    WITH CHECK (wm_has_role(org_id, 'owner') AND updated_by = wm_current_user());
CREATE POLICY team_targets_update ON team_targets FOR UPDATE TO wordmobile_app
    USING (wm_has_role(org_id, 'owner'))
    WITH CHECK (wm_has_role(org_id, 'owner') AND updated_by = wm_current_user());
CREATE POLICY team_targets_delete ON team_targets FOR DELETE TO wordmobile_app
    USING (wm_has_role(org_id, 'owner'));

SELECT wm_close_public_api();
