-- Le lien permanent avec GitHub (docs/48) : relier une fois, puis envoyer le
-- code sans redonner de jeton.
--
-- Les deux jetons sont chiffrés par le serveur (`src/github.rs`) avec une clé
-- qui n'est pas dans la base : une copie de la base ne donne aucun accès à
-- GitHub. Une personne a un seul lien, et personne d'autre ne le lit, pas même
-- le propriétaire de son équipe. Supprimer le compte efface le lien.

CREATE TABLE github_links (
    user_id            uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    login              text NOT NULL CHECK (login ~ '^[A-Za-z0-9_-]{1,100}$'),
    access_token       bytea NOT NULL CHECK (octet_length(access_token) BETWEEN 29 AND 2048),
    access_expires_at  timestamptz NOT NULL,
    refresh_token      bytea NOT NULL CHECK (octet_length(refresh_token) BETWEEN 29 AND 2048),
    refresh_expires_at timestamptz NOT NULL,
    linked_at          timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE github_links ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON github_links TO wordmobile_app;

CREATE POLICY github_links_own ON github_links FOR ALL TO wordmobile_app
    USING (user_id = wm_current_user())
    WITH CHECK (user_id = wm_current_user());

SELECT wm_close_public_api();
