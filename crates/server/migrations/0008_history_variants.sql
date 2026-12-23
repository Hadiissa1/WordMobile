-- Étape 8 : historique et variantes d'un écran.
--
-- 1. Versions nommées. Le serveur ne garde que les N dernières révisions
--    d'un design ; une révision à laquelle on a donné un nom (« avant la
--    refonte ») est gardée tant qu'elle a ce nom.
-- 2. Variantes : d'autres propositions pour un même écran, rangées **à côté**
--    du design (docs/10). Le design garde un seul arbre par écran : Claude
--    Code lit toujours l'écran retenu, jamais une variante.

ALTER TABLE design_versions
    ADD COLUMN label text CHECK (char_length(label) BETWEEN 1 AND 100);

-- Une révision ne se modifie jamais ; seul son nom peut changer.
GRANT UPDATE (label) ON design_versions TO wordmobile_app;
CREATE POLICY versions_label ON design_versions FOR UPDATE TO wordmobile_app
    USING (wm_has_role(wm_design_org(design_id), 'editor'))
    WITH CHECK (wm_has_role(wm_design_org(design_id), 'editor'));

CREATE TABLE screen_variants (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id     uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    -- Id de l'écran dans le design (l'écran peut changer ou disparaître).
    screen_id      text NOT NULL CHECK (char_length(screen_id) BETWEEN 1 AND 20000),
    name           text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
    -- Un design complet à un seul écran : les tokens du moment et l'écran.
    -- La variante reste donc lisible même si le thème du design change.
    document       jsonb NOT NULL CHECK (jsonb_typeof(document) = 'object'),
    size_bytes     integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 524288),
    created_by     uuid REFERENCES users (id) ON DELETE SET NULL,
    created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX screen_variants_project_idx ON screen_variants (project_id, created_at DESC, id DESC);

ALTER TABLE screen_variants ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON screen_variants TO wordmobile_app;

-- Mêmes règles que le design : lues par les membres, ajoutées et retirées
-- par un éditeur.
CREATE POLICY screen_variants_read ON screen_variants FOR SELECT TO wordmobile_app
    USING (wm_has_role(wm_project_org(project_id), 'viewer'));
CREATE POLICY screen_variants_insert ON screen_variants FOR INSERT TO wordmobile_app
    WITH CHECK (wm_has_role(wm_project_org(project_id), 'editor')
                AND created_by = wm_current_user());
CREATE POLICY screen_variants_delete ON screen_variants FOR DELETE TO wordmobile_app
    USING (wm_has_role(wm_project_org(project_id), 'editor'));

SELECT wm_close_public_api();
