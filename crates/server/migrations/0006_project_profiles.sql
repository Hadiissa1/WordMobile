-- Étape 6 : profil du vrai projet (thème et composants maison), envoyé par
-- Claude Code avec l'outil MCP `push_project_profile`.
--
-- Un projet WordMobile a au plus un profil : le dernier envoyé remplace le
-- précédent (`revision` augmente à chaque envoi). Le profil est vérifié par
-- le serveur (crates/profiles, module project) avant d'arriver ici ; la base
-- borne quand même sa taille et sa forme.
--
-- Droits : mêmes règles que le design du projet. Les membres le lisent, un
-- éditeur l'envoie ou le remplace, un éditeur le retire.

CREATE TABLE project_profiles (
    project_id  uuid PRIMARY KEY REFERENCES projects (id) ON DELETE CASCADE,
    -- Techno déclarée (`react-native`, `flutter`, ou une autre pas encore prise en charge).
    target      text NOT NULL CHECK (target ~ '^[a-z][a-z0-9-]{1,39}$'),
    profile     jsonb NOT NULL
                CHECK (jsonb_typeof(profile) = 'object' AND pg_column_size(profile) <= 262144),
    revision    bigint NOT NULL DEFAULT 1 CHECK (revision >= 1),
    updated_by  uuid REFERENCES users (id) ON DELETE SET NULL,
    updated_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE project_profiles ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE (target, profile, revision, updated_by, updated_at), DELETE
    ON project_profiles TO wordmobile_app;

CREATE POLICY project_profiles_read ON project_profiles FOR SELECT TO wordmobile_app
    USING (wm_has_role(wm_project_org(project_id), 'viewer'));
CREATE POLICY project_profiles_insert ON project_profiles FOR INSERT TO wordmobile_app
    WITH CHECK (wm_has_role(wm_project_org(project_id), 'editor')
                AND updated_by = wm_current_user());
CREATE POLICY project_profiles_update ON project_profiles FOR UPDATE TO wordmobile_app
    USING (wm_has_role(wm_project_org(project_id), 'editor'))
    WITH CHECK (wm_has_role(wm_project_org(project_id), 'editor')
                AND updated_by = wm_current_user());
CREATE POLICY project_profiles_delete ON project_profiles FOR DELETE TO wordmobile_app
    USING (wm_has_role(wm_project_org(project_id), 'editor'));

SELECT wm_close_public_api();
