-- F3 : comptes (connexion OIDC), invitations, et isolation des équipes par
-- la sécurité au niveau des lignes (RLS) de PostgreSQL.
--
-- Principe : le serveur ne lit ni n'écrit jamais les tables avec le rôle
-- propriétaire. Chaque connexion de l'API prend le rôle `wordmobile_app`
-- (sans BYPASSRLS), et chaque requête HTTP ouvre une transaction qui dit
-- « je suis la personne X » (`wordmobile.user_id`). Les règles ci-dessous
-- filtrent alors chaque ligne : même un bug dans le code Rust (une condition
-- WHERE oubliée) ne peut pas lire ni modifier les données d'une autre équipe.
--
-- Les rares opérations qui doivent voir au-delà de ces règles (retrouver un
-- jeton, première connexion, accepter une invitation) passent par des
-- fonctions SECURITY DEFINER courtes, au chemin de recherche figé, que seul
-- `wordmobile_app` peut appeler.

-- ---------------------------------------------------------------------------
-- Rôle de l'application
-- ---------------------------------------------------------------------------
-- Les rôles sont communs à tout le serveur PostgreSQL : on tolère qu'il
-- existe déjà (autre base, autre copie qui migre en même temps).
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wordmobile_app') THEN
        BEGIN
            CREATE ROLE wordmobile_app NOLOGIN NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE;
        EXCEPTION WHEN duplicate_object OR unique_violation THEN
            NULL;
        END;
    END IF;
    IF NOT pg_has_role(current_user, 'wordmobile_app', 'MEMBER') THEN
        BEGIN
            EXECUTE format('GRANT wordmobile_app TO %I', current_user);
        EXCEPTION WHEN OTHERS THEN
            IF NOT pg_has_role(current_user, 'wordmobile_app', 'MEMBER') THEN
                RAISE;
            END IF;
        END;
    END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO wordmobile_app;

-- ---------------------------------------------------------------------------
-- Comptes : identité OIDC
-- ---------------------------------------------------------------------------
-- Une personne est reconnue par le couple (émetteur, sujet) du fournisseur
-- d'identité. Le mot de passe et les passkeys restent chez le fournisseur.
ALTER TABLE users
    ADD COLUMN idp_issuer text CHECK (char_length(idp_issuer) BETWEEN 1 AND 255),
    ADD COLUMN email text CHECK (char_length(email) BETWEEN 3 AND 320),
    -- « Déconnecter partout » : les jetons OIDC émis avant cette date sont refusés.
    ADD COLUMN sessions_revoked_at timestamptz,
    ADD CONSTRAINT users_idp_pair CHECK ((idp_issuer IS NULL) = (idp_subject IS NULL));
ALTER TABLE users DROP CONSTRAINT users_idp_subject_key;
CREATE UNIQUE INDEX users_idp_identity_idx ON users (idp_issuer, idp_subject);

-- ---------------------------------------------------------------------------
-- Invitations
-- ---------------------------------------------------------------------------
-- Un lien secret, à usage unique, avec une date d'expiration. Comme pour les
-- jetons d'accès, seule l'empreinte SHA-256 est gardée.
CREATE TABLE invitations (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id      uuid NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
    role        text NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
    -- Facultatif : si présent, seule une personne avec cette adresse
    -- (vérifiée par le fournisseur d'identité) peut accepter.
    email       text CHECK (char_length(email) BETWEEN 3 AND 320),
    token_hash  bytea NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
    prefix      text NOT NULL CHECK (char_length(prefix) BETWEEN 1 AND 16),
    created_by  uuid REFERENCES users (id) ON DELETE SET NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    expires_at  timestamptz NOT NULL,
    accepted_at timestamptz,
    accepted_by uuid REFERENCES users (id) ON DELETE SET NULL,
    revoked_at  timestamptz,
    CHECK (expires_at > created_at),
    CHECK (accepted_by IS NULL OR accepted_at IS NOT NULL)
);
CREATE INDEX invitations_org_idx ON invitations (org_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- Fonctions d'aide des règles
-- ---------------------------------------------------------------------------
-- La personne de la transaction en cours (NULL si aucune).
CREATE FUNCTION wm_current_user() RETURNS uuid
LANGUAGE sql STABLE
SET search_path = pg_catalog, public
AS $$ SELECT nullif(current_setting('wordmobile.user_id', true), '')::uuid $$;

CREATE FUNCTION wm_role_rank(r text) RETURNS int
LANGUAGE sql IMMUTABLE
SET search_path = pg_catalog, public
AS $$ SELECT CASE r WHEN 'owner' THEN 3 WHEN 'editor' THEN 2 WHEN 'viewer' THEN 1 ELSE 0 END $$;

-- Rôle de la personne courante dans une équipe. SECURITY DEFINER : lit
-- `memberships` sans repasser par ses propres règles (sinon récursion).
CREATE FUNCTION wm_org_role(org uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT role FROM memberships WHERE org_id = org AND user_id = wm_current_user()
$$;

CREATE FUNCTION wm_has_role(org uuid, min_role text) RETURNS boolean
LANGUAGE sql STABLE
SET search_path = pg_catalog, public
AS $$ SELECT coalesce(wm_role_rank(wm_org_role(org)) >= wm_role_rank(min_role), false) $$;

CREATE FUNCTION wm_project_org(project uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$ SELECT org_id FROM projects WHERE id = project $$;

CREATE FUNCTION wm_design_org(design uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT p.org_id FROM designs d JOIN projects p ON p.id = d.project_id WHERE d.id = design
$$;

-- Les deux personnes partagent-elles au moins une équipe ?
CREATE FUNCTION wm_shares_org(other uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM memberships a
          JOIN memberships b ON b.org_id = a.org_id
         WHERE a.user_id = wm_current_user() AND b.user_id = other
    )
$$;

-- Verrou sur une équipe, pour que les quotas tiennent avec des requêtes
-- simultanées. Ne lit rien : ne révèle rien.
CREATE FUNCTION wm_lock_org(org uuid) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$ SELECT pg_advisory_xact_lock(hashtextextended('wm_org:' || org::text, 0)) $$;

-- ---------------------------------------------------------------------------
-- Fonctions qui passent la frontière (connexion, invitation)
-- ---------------------------------------------------------------------------
-- Retrouve le jeton d'API par son empreinte, avant de savoir qui appelle.
CREATE FUNCTION wm_auth_api_token(hash bytea)
RETURNS TABLE (token_id uuid, user_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
#variable_conflict use_column
BEGIN
    RETURN QUERY
        SELECT t.id, t.user_id
          FROM api_tokens t
          JOIN users u ON u.id = t.user_id
         WHERE t.token_hash = hash
           AND t.revoked_at IS NULL
           AND t.expires_at > now()
           AND u.disabled_at IS NULL;
    -- Dernière utilisation, au plus toutes les 5 minutes.
    UPDATE api_tokens SET last_used_at = now()
     WHERE token_hash = hash
       AND (last_used_at IS NULL OR last_used_at < now() - interval '5 minutes');
END
$$;

-- Connexion OIDC : retrouve la personne, ou la crée avec son équipe
-- personnelle à sa première connexion. Renvoie aussi de quoi refuser un
-- compte désactivé ou une session révoquée.
CREATE FUNCTION wm_login_oidc(p_issuer text, p_subject text, p_name text, p_email text)
RETURNS TABLE (user_id uuid, disabled boolean, sessions_revoked_at timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
#variable_conflict use_column
DECLARE
    uid uuid;
    org uuid;
BEGIN
    SELECT u.id INTO uid FROM users u
     WHERE u.idp_issuer = p_issuer AND u.idp_subject = p_subject;
    IF uid IS NULL THEN
        INSERT INTO users (display_name, idp_issuer, idp_subject, email)
        VALUES (p_name, p_issuer, p_subject, p_email)
        ON CONFLICT (idp_issuer, idp_subject) DO NOTHING
        RETURNING id INTO uid;
        IF uid IS NOT NULL THEN
            INSERT INTO organizations (name)
            VALUES (left('Équipe de ' || p_name, 100))
            RETURNING id INTO org;
            INSERT INTO memberships (org_id, user_id, role) VALUES (org, uid, 'owner');
        ELSE
            -- Première connexion simultanée : l'autre requête a créé le compte.
            SELECT u.id INTO uid FROM users u
             WHERE u.idp_issuer = p_issuer AND u.idp_subject = p_subject;
        END IF;
    ELSIF p_email IS NOT NULL THEN
        -- L'adresse vérifiée peut changer chez le fournisseur.
        UPDATE users SET email = p_email
         WHERE id = uid AND email IS DISTINCT FROM p_email;
    END IF;
    RETURN QUERY
        SELECT u.id, u.disabled_at IS NOT NULL, u.sessions_revoked_at
          FROM users u WHERE u.id = uid;
END
$$;

-- Crée une équipe dont la personne courante est propriétaire.
CREATE FUNCTION wm_create_org(p_name text) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
#variable_conflict use_column
DECLARE
    me uuid := wm_current_user();
    org uuid;
BEGIN
    IF me IS NULL THEN
        RAISE EXCEPTION 'aucune personne connectée' USING ERRCODE = '42501';
    END IF;
    INSERT INTO organizations (name) VALUES (p_name) RETURNING id INTO org;
    INSERT INTO memberships (org_id, user_id, role) VALUES (org, me, 'owner');
    RETURN org;
END
$$;

-- Accepte une invitation pour la personne courante. Le résultat `status` :
-- 'joined', 'invalid' (inconnue, expirée, révoquée ou déjà utilisée),
-- 'email_mismatch', 'already_member', 'org_full'.
CREATE FUNCTION wm_accept_invitation(hash bytea, max_members int)
RETURNS TABLE (status text, org_id uuid, role text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
#variable_conflict use_column
DECLARE
    me uuid := wm_current_user();
    inv invitations%ROWTYPE;
    my_email text;
    n int;
BEGIN
    IF me IS NULL THEN
        RAISE EXCEPTION 'aucune personne connectée' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO inv FROM invitations i WHERE i.token_hash = hash FOR UPDATE;
    IF NOT FOUND OR inv.revoked_at IS NOT NULL OR inv.accepted_at IS NOT NULL
       OR inv.expires_at <= now() THEN
        RETURN QUERY SELECT 'invalid'::text, NULL::uuid, NULL::text;
        RETURN;
    END IF;
    IF inv.email IS NOT NULL THEN
        SELECT u.email INTO my_email FROM users u WHERE u.id = me;
        IF my_email IS NULL OR lower(my_email) <> lower(inv.email) THEN
            RETURN QUERY SELECT 'email_mismatch'::text, NULL::uuid, NULL::text;
            RETURN;
        END IF;
    END IF;
    IF EXISTS (SELECT 1 FROM memberships m WHERE m.org_id = inv.org_id AND m.user_id = me) THEN
        RETURN QUERY SELECT 'already_member'::text, inv.org_id, NULL::text;
        RETURN;
    END IF;
    PERFORM wm_lock_org(inv.org_id);
    SELECT count(*) INTO n FROM memberships m WHERE m.org_id = inv.org_id;
    IF n >= max_members THEN
        RETURN QUERY SELECT 'org_full'::text, NULL::uuid, NULL::text;
        RETURN;
    END IF;
    INSERT INTO memberships (org_id, user_id, role) VALUES (inv.org_id, me, inv.role);
    UPDATE invitations SET accepted_at = now(), accepted_by = me WHERE id = inv.id;
    RETURN QUERY SELECT 'joined'::text, inv.org_id, inv.role;
END
$$;

-- Une équipe garde toujours au moins un propriétaire. Ne s'applique qu'aux
-- changements directs : la suppression d'une équipe ou d'un compte (en
-- cascade) reste possible.
CREATE FUNCTION wm_keep_an_owner() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF pg_trigger_depth() > 1 OR OLD.role <> 'owner'
       OR (TG_OP = 'UPDATE' AND NEW.role = 'owner') THEN
        IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
        RETURN NEW;
    END IF;
    -- Sérialise les changements de rôle d'une même équipe.
    PERFORM wm_lock_org(OLD.org_id);
    IF NOT EXISTS (
        SELECT 1 FROM memberships m
         WHERE m.org_id = OLD.org_id AND m.role = 'owner' AND m.user_id <> OLD.user_id
    ) THEN
        RAISE EXCEPTION 'une équipe doit garder au moins un propriétaire'
            USING ERRCODE = 'P0001', HINT = 'wm_last_owner';
    END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END
$$;

CREATE TRIGGER memberships_keep_an_owner
    BEFORE UPDATE OF role OR DELETE ON memberships
    FOR EACH ROW EXECUTE FUNCTION wm_keep_an_owner();

-- ---------------------------------------------------------------------------
-- Droits SQL du rôle de l'application (au plus juste, colonne par colonne)
-- ---------------------------------------------------------------------------
GRANT SELECT, UPDATE (display_name, sessions_revoked_at) ON users TO wordmobile_app;
GRANT SELECT, UPDATE (name), DELETE ON organizations TO wordmobile_app;
GRANT SELECT, UPDATE (role), DELETE ON memberships TO wordmobile_app;
GRANT SELECT, INSERT, UPDATE (revoked_at) ON api_tokens TO wordmobile_app;
GRANT SELECT, INSERT, UPDATE (name, updated_at), DELETE ON projects TO wordmobile_app;
GRANT SELECT, INSERT, DELETE,
      UPDATE (document, schema_version, revision, size_bytes, updated_by, updated_at)
   ON designs TO wordmobile_app;
GRANT SELECT, INSERT, DELETE ON design_versions TO wordmobile_app;
GRANT SELECT, INSERT, UPDATE (revoked_at) ON invitations TO wordmobile_app;

-- Les fonctions SECURITY DEFINER ne sont appelables que par l'application.
DO $$
DECLARE f text;
BEGIN
    FOREACH f IN ARRAY ARRAY[
        'wm_org_role(uuid)', 'wm_project_org(uuid)', 'wm_design_org(uuid)',
        'wm_shares_org(uuid)', 'wm_lock_org(uuid)', 'wm_auth_api_token(bytea)',
        'wm_login_oidc(text,text,text,text)', 'wm_create_org(text)',
        'wm_accept_invitation(bytea,int)', 'wm_keep_an_owner()'
    ] LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO wordmobile_app', f);
    END LOOP;
END
$$;

-- Sur Supabase, les rôles `anon` et `authenticated` reçoivent par défaut des
-- droits sur le schéma public (API REST automatique). WordMobile ne s'en
-- sert pas : on les retire, en plus des règles qui ne les autorisent à rien.
DO $$
DECLARE r text;
BEGIN
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
            EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', r);
            EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM %I', r);
            EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', r);
        END IF;
    END LOOP;
END
$$;

-- ---------------------------------------------------------------------------
-- Règles par ligne
-- ---------------------------------------------------------------------------
ALTER TABLE users           ENABLE ROW LEVEL SECURITY;
ALTER TABLE organizations   ENABLE ROW LEVEL SECURITY;
ALTER TABLE memberships     ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_tokens      ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects        ENABLE ROW LEVEL SECURITY;
ALTER TABLE designs         ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE invitations     ENABLE ROW LEVEL SECURITY;

-- Personnes : soi-même, et les membres de ses équipes.
CREATE POLICY users_read ON users FOR SELECT TO wordmobile_app
    USING (id = wm_current_user() OR wm_shares_org(id));
CREATE POLICY users_update_self ON users FOR UPDATE TO wordmobile_app
    USING (id = wm_current_user()) WITH CHECK (id = wm_current_user());

-- Équipes : visibles par leurs membres ; renommées ou supprimées par un propriétaire.
CREATE POLICY orgs_read ON organizations FOR SELECT TO wordmobile_app
    USING (wm_org_role(id) IS NOT NULL);
CREATE POLICY orgs_update ON organizations FOR UPDATE TO wordmobile_app
    USING (wm_has_role(id, 'owner')) WITH CHECK (wm_has_role(id, 'owner'));
CREATE POLICY orgs_delete ON organizations FOR DELETE TO wordmobile_app
    USING (wm_has_role(id, 'owner'));

-- Adhésions : visibles par les membres de l'équipe ; rôle changé par un
-- propriétaire ; on peut retirer quelqu'un (propriétaire) ou partir soi-même.
CREATE POLICY members_read ON memberships FOR SELECT TO wordmobile_app
    USING (wm_org_role(org_id) IS NOT NULL);
CREATE POLICY members_update ON memberships FOR UPDATE TO wordmobile_app
    USING (wm_has_role(org_id, 'owner')) WITH CHECK (wm_has_role(org_id, 'owner'));
CREATE POLICY members_delete ON memberships FOR DELETE TO wordmobile_app
    USING (wm_has_role(org_id, 'owner') OR user_id = wm_current_user());

-- Jetons d'API : uniquement les siens.
CREATE POLICY tokens_own ON api_tokens FOR ALL TO wordmobile_app
    USING (user_id = wm_current_user()) WITH CHECK (user_id = wm_current_user());

-- Projets : lus par les membres, créés et modifiés par un éditeur,
-- supprimés par un propriétaire.
CREATE POLICY projects_read ON projects FOR SELECT TO wordmobile_app
    USING (wm_has_role(org_id, 'viewer'));
CREATE POLICY projects_insert ON projects FOR INSERT TO wordmobile_app
    WITH CHECK (wm_has_role(org_id, 'editor') AND created_by = wm_current_user());
CREATE POLICY projects_update ON projects FOR UPDATE TO wordmobile_app
    USING (wm_has_role(org_id, 'editor')) WITH CHECK (wm_has_role(org_id, 'editor'));
CREATE POLICY projects_delete ON projects FOR DELETE TO wordmobile_app
    USING (wm_has_role(org_id, 'owner'));

-- Designs : mêmes droits que leur projet.
CREATE POLICY designs_read ON designs FOR SELECT TO wordmobile_app
    USING (wm_has_role(wm_project_org(project_id), 'viewer'));
CREATE POLICY designs_insert ON designs FOR INSERT TO wordmobile_app
    WITH CHECK (wm_has_role(wm_project_org(project_id), 'editor')
                AND updated_by = wm_current_user());
CREATE POLICY designs_update ON designs FOR UPDATE TO wordmobile_app
    USING (wm_has_role(wm_project_org(project_id), 'editor'))
    WITH CHECK (wm_has_role(wm_project_org(project_id), 'editor')
                AND updated_by = wm_current_user());
CREATE POLICY designs_delete ON designs FOR DELETE TO wordmobile_app
    USING (wm_has_role(wm_project_org(project_id), 'owner'));

-- Historique : lu par les membres ; ajouté et élagué par un éditeur.
CREATE POLICY versions_read ON design_versions FOR SELECT TO wordmobile_app
    USING (wm_has_role(wm_design_org(design_id), 'viewer'));
CREATE POLICY versions_insert ON design_versions FOR INSERT TO wordmobile_app
    WITH CHECK (wm_has_role(wm_design_org(design_id), 'editor')
                AND created_by = wm_current_user());
CREATE POLICY versions_delete ON design_versions FOR DELETE TO wordmobile_app
    USING (wm_has_role(wm_design_org(design_id), 'editor'));

-- Invitations : gérées par les propriétaires de l'équipe. Les invités ne
-- les lisent jamais directement (voir wm_accept_invitation).
CREATE POLICY invitations_read ON invitations FOR SELECT TO wordmobile_app
    USING (wm_has_role(org_id, 'owner'));
CREATE POLICY invitations_insert ON invitations FOR INSERT TO wordmobile_app
    WITH CHECK (wm_has_role(org_id, 'owner') AND created_by = wm_current_user());
CREATE POLICY invitations_update ON invitations FOR UPDATE TO wordmobile_app
    USING (wm_has_role(org_id, 'owner')) WITH CHECK (wm_has_role(org_id, 'owner'));
