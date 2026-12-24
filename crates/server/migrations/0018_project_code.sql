-- Code écrit à la main dans le panneau Code, que l'écran ne sait pas montrer
-- (docs/43-modifier-le-code.md).
--
-- Il a sa propre table : le document du design ne contient jamais de code. Il
-- va avec une révision du design ; un projet en a au plus un.
--
-- Droits : comme le design. Les membres lisent, un éditeur écrit.

CREATE TABLE project_code (
    project_id       uuid PRIMARY KEY REFERENCES projects (id) ON DELETE CASCADE,
    code             jsonb NOT NULL
                     CHECK (jsonb_typeof(code) = 'object' AND pg_column_size(code) <= 1572864),
    design_revision  bigint NOT NULL CHECK (design_revision >= 1),
    updated_by       uuid REFERENCES users (id) ON DELETE SET NULL,
    updated_at       timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE project_code ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE (code, design_revision, updated_by, updated_at), DELETE
    ON project_code TO wordmobile_app;

CREATE POLICY project_code_read ON project_code FOR SELECT TO wordmobile_app
    USING (wm_has_role(wm_project_org(project_id), 'viewer'));
CREATE POLICY project_code_insert ON project_code FOR INSERT TO wordmobile_app
    WITH CHECK (wm_has_role(wm_project_org(project_id), 'editor')
                AND updated_by = wm_current_user());
CREATE POLICY project_code_update ON project_code FOR UPDATE TO wordmobile_app
    USING (wm_has_role(wm_project_org(project_id), 'editor'))
    WITH CHECK (wm_has_role(wm_project_org(project_id), 'editor')
                AND updated_by = wm_current_user());
CREATE POLICY project_code_delete ON project_code FOR DELETE TO wordmobile_app
    USING (wm_has_role(wm_project_org(project_id), 'editor'));

SELECT wm_close_public_api();
