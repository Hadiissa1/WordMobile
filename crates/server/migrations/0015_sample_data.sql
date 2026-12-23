-- Étape 19 : exemples de données réelles du projet, envoyés par Claude Code
-- avec l'outil MCP `push_sample_data`, ou depuis l'éditeur.
--
-- Ces valeurs peuvent être privées : elles ont leur propre table, jamais le
-- document du design (exporté, versionné, envoyé à l'IA). Un projet a au plus
-- un envoi ; le nouveau remplace le précédent, sans historique.
--
-- Droits : comme le profil de projet. Les membres lisent, un éditeur écrit.

CREATE TABLE sample_data (
    project_id  uuid PRIMARY KEY REFERENCES projects (id) ON DELETE CASCADE,
    data        jsonb NOT NULL
                CHECK (jsonb_typeof(data) = 'object' AND pg_column_size(data) <= 262144),
    revision    bigint NOT NULL DEFAULT 1 CHECK (revision >= 1),
    updated_by  uuid REFERENCES users (id) ON DELETE SET NULL,
    updated_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE sample_data ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE (data, revision, updated_by, updated_at), DELETE
    ON sample_data TO wordmobile_app;

CREATE POLICY sample_data_read ON sample_data FOR SELECT TO wordmobile_app
    USING (wm_has_role(wm_project_org(project_id), 'viewer'));
CREATE POLICY sample_data_insert ON sample_data FOR INSERT TO wordmobile_app
    WITH CHECK (wm_has_role(wm_project_org(project_id), 'editor')
                AND updated_by = wm_current_user());
CREATE POLICY sample_data_update ON sample_data FOR UPDATE TO wordmobile_app
    USING (wm_has_role(wm_project_org(project_id), 'editor'))
    WITH CHECK (wm_has_role(wm_project_org(project_id), 'editor')
                AND updated_by = wm_current_user());
CREATE POLICY sample_data_delete ON sample_data FOR DELETE TO wordmobile_app
    USING (wm_has_role(wm_project_org(project_id), 'editor'));

SELECT wm_close_public_api();
