-- F2 : schéma initial de WordMobile.
-- Règles : chaque table a des contraintes qui refusent les données absurdes
-- même si le code a un bug ; les suppressions se propagent proprement.
-- Les migrations ne sont jamais modifiées une fois publiées : on en ajoute.

-- Personnes. Le mot de passe n'existe pas ici : la connexion forte (OIDC,
-- passkeys) arrive en F3 et ne stockera que `idp_subject`.
CREATE TABLE users (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    display_name text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 100),
    idp_subject  text UNIQUE CHECK (char_length(idp_subject) BETWEEN 1 AND 255),
    created_at   timestamptz NOT NULL DEFAULT now(),
    disabled_at  timestamptz
);

-- Équipes. Chaque personne a au moins son équipe personnelle.
CREATE TABLE organizations (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name       text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE memberships (
    org_id     uuid NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
    user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    role       text NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (org_id, user_id)
);
CREATE INDEX memberships_user_idx ON memberships (user_id);

-- Jetons d'accès à l'API. Seule l'empreinte SHA-256 est gardée : une fuite
-- de la base ne donne aucun jeton utilisable.
CREATE TABLE api_tokens (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
    token_hash   bytea NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
    prefix       text NOT NULL CHECK (char_length(prefix) BETWEEN 1 AND 16),
    created_at   timestamptz NOT NULL DEFAULT now(),
    expires_at   timestamptz NOT NULL,
    revoked_at   timestamptz,
    last_used_at timestamptz,
    CHECK (expires_at > created_at)
);
CREATE INDEX api_tokens_user_idx ON api_tokens (user_id);

CREATE TABLE projects (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id     uuid NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
    name       text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
    created_by uuid REFERENCES users (id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
-- Liste paginée des projets d'une équipe, du plus récent au plus ancien.
CREATE INDEX projects_org_created_idx ON projects (org_id, created_at DESC, id DESC);

-- Le design courant d'un projet : le document JSON validé par
-- crates/validator. `revision` sert au contrôle de concurrence optimiste :
-- une écriture doit citer la révision qu'elle remplace.
CREATE TABLE designs (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id     uuid NOT NULL UNIQUE REFERENCES projects (id) ON DELETE CASCADE,
    document       jsonb NOT NULL CHECK (jsonb_typeof(document) = 'object'),
    schema_version text NOT NULL CHECK (char_length(schema_version) BETWEEN 1 AND 16),
    revision       bigint NOT NULL CHECK (revision >= 1),
    size_bytes     integer NOT NULL CHECK (size_bytes >= 0),
    updated_by     uuid REFERENCES users (id) ON DELETE SET NULL,
    updated_at     timestamptz NOT NULL DEFAULT now()
);

-- Historique : une ligne par révision enregistrée. Le serveur garde les N
-- dernières (réglable) pour que l'historique ne grossisse pas sans fin.
CREATE TABLE design_versions (
    design_id      uuid NOT NULL REFERENCES designs (id) ON DELETE CASCADE,
    revision       bigint NOT NULL CHECK (revision >= 1),
    document       jsonb NOT NULL,
    schema_version text NOT NULL,
    size_bytes     integer NOT NULL CHECK (size_bytes >= 0),
    created_by     uuid REFERENCES users (id) ON DELETE SET NULL,
    created_at     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (design_id, revision)
);
