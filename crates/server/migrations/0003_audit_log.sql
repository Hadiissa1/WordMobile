-- F4 : journal d'audit des actions sensibles.
--
-- Principe :
--
-- - le journal est **en ajout seul** : l'application ne peut ni le modifier
--   ni l'effacer (aucun droit SQL), et un déclencheur refuse toute
--   modification ou suppression, même au propriétaire des tables ;
-- - l'application n'écrit pas directement dans la table : elle appelle
--   `wm_audit()`, qui prend l'auteur dans la transaction (`wordmobile.user_id`).
--   Personne ne peut donc écrire une entrée au nom d'un autre, ni dans le
--   journal d'une équipe dont il n'est pas membre ;
-- - l'entrée est écrite dans la **même transaction** que l'action : si
--   l'action échoue, l'entrée disparaît avec elle ; si l'action réussit,
--   l'entrée existe forcément ;
-- - pas de clé étrangère vers les personnes ni les équipes : la trace reste
--   après la suppression d'une équipe ;
-- - lecture : les propriétaires d'une équipe lisent le journal de l'équipe ;
--   chacun lit ses propres actions personnelles (jetons, déconnexion).
--
-- Données personnelles gardées au minimum : identifiants, adresse IP et
-- identifiant de requête. Jamais de jeton, de secret ni d'adresse e-mail.

CREATE TABLE audit_log (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    at          timestamptz NOT NULL DEFAULT clock_timestamp(),
    -- Auteur de l'action (NULL : action du système, en ligne de commande).
    actor_id    uuid,
    -- Équipe concernée (NULL : action personnelle).
    org_id      uuid,
    action      text NOT NULL CHECK (action ~ '^[a-z_]{1,30}\.[a-z_]{1,30}$'),
    target_type text CHECK (target_type ~ '^[a-z_]{1,30}$'),
    target_id   uuid,
    -- Comment l'auteur s'est authentifié.
    via         text NOT NULL CHECK (via IN ('api_token', 'oidc', 'system')),
    token_id    uuid,
    ip          inet,
    request_id  text CHECK (char_length(request_id) BETWEEN 1 AND 64),
    details     jsonb NOT NULL DEFAULT '{}'::jsonb
                CHECK (jsonb_typeof(details) = 'object' AND pg_column_size(details) <= 2048),
    CHECK (via = 'system' OR actor_id IS NOT NULL),
    CHECK ((target_type IS NULL) = (target_id IS NULL))
);
CREATE INDEX audit_log_org_idx ON audit_log (org_id, id DESC) WHERE org_id IS NOT NULL;
CREATE INDEX audit_log_actor_idx ON audit_log (actor_id, id DESC);

-- Ajout seul : aucune modification, aucune suppression.
CREATE FUNCTION wm_audit_append_only() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    RAISE EXCEPTION 'le journal d''audit est en ajout seul'
        USING ERRCODE = '42501';
END
$$;

CREATE TRIGGER audit_log_no_update
    BEFORE UPDATE OR DELETE ON audit_log
    FOR EACH ROW EXECUTE FUNCTION wm_audit_append_only();
CREATE TRIGGER audit_log_no_truncate
    BEFORE TRUNCATE ON audit_log
    FOR EACH STATEMENT EXECUTE FUNCTION wm_audit_append_only();

-- Écrit une entrée au nom de la personne de la transaction en cours.
CREATE FUNCTION wm_audit(
    p_action text,
    p_org uuid,
    p_target_type text,
    p_target_id uuid,
    p_via text,
    p_token uuid,
    p_ip inet,
    p_request_id text,
    p_details jsonb
) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    me uuid := wm_current_user();
BEGIN
    IF me IS NULL THEN
        RAISE EXCEPTION 'aucune personne connectée' USING ERRCODE = '42501';
    END IF;
    IF p_via NOT IN ('api_token', 'oidc') THEN
        RAISE EXCEPTION 'origine invalide' USING ERRCODE = '42501';
    END IF;
    -- On n'écrit que dans le journal d'une équipe dont on est membre.
    IF p_org IS NOT NULL AND wm_org_role(p_org) IS NULL THEN
        RAISE EXCEPTION 'pas membre de cette équipe' USING ERRCODE = '42501';
    END IF;
    -- Un jeton d'API cité doit être le sien.
    IF p_token IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM api_tokens t WHERE t.id = p_token AND t.user_id = me
    ) THEN
        RAISE EXCEPTION 'jeton inconnu' USING ERRCODE = '42501';
    END IF;
    INSERT INTO audit_log (actor_id, org_id, action, target_type, target_id,
                           via, token_id, ip, request_id, details)
    VALUES (me, p_org, p_action, p_target_type, p_target_id,
            p_via, p_token, p_ip, left(p_request_id, 64), coalesce(p_details, '{}'::jsonb));
END
$$;

-- Première connexion OIDC : même fonction qu'en 0002, plus une entrée
-- `account.created` dans le journal de la nouvelle équipe personnelle.
CREATE OR REPLACE FUNCTION wm_login_oidc(p_issuer text, p_subject text, p_name text, p_email text)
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
            INSERT INTO audit_log (actor_id, org_id, action, target_type, target_id, via)
            VALUES (uid, org, 'account.created', 'user', uid, 'oidc');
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

-- Accepter une invitation renvoie aussi son identifiant, pour le journal
-- (la personne qui accepte ne peut pas lire la table des invitations).
DROP FUNCTION wm_accept_invitation(bytea, int);
CREATE FUNCTION wm_accept_invitation(hash bytea, max_members int)
RETURNS TABLE (status text, org_id uuid, role text, invitation_id uuid)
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
        RETURN QUERY SELECT 'invalid'::text, NULL::uuid, NULL::text, NULL::uuid;
        RETURN;
    END IF;
    IF inv.email IS NOT NULL THEN
        SELECT u.email INTO my_email FROM users u WHERE u.id = me;
        IF my_email IS NULL OR lower(my_email) <> lower(inv.email) THEN
            RETURN QUERY SELECT 'email_mismatch'::text, NULL::uuid, NULL::text, NULL::uuid;
            RETURN;
        END IF;
    END IF;
    IF EXISTS (SELECT 1 FROM memberships m WHERE m.org_id = inv.org_id AND m.user_id = me) THEN
        RETURN QUERY SELECT 'already_member'::text, inv.org_id, NULL::text, NULL::uuid;
        RETURN;
    END IF;
    PERFORM wm_lock_org(inv.org_id);
    SELECT count(*) INTO n FROM memberships m WHERE m.org_id = inv.org_id;
    IF n >= max_members THEN
        RETURN QUERY SELECT 'org_full'::text, NULL::uuid, NULL::text, NULL::uuid;
        RETURN;
    END IF;
    INSERT INTO memberships (org_id, user_id, role) VALUES (inv.org_id, me, inv.role);
    UPDATE invitations SET accepted_at = now(), accepted_by = me WHERE id = inv.id;
    RETURN QUERY SELECT 'joined'::text, inv.org_id, inv.role, inv.id;
END
$$;
REVOKE ALL ON FUNCTION wm_accept_invitation(bytea, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wm_accept_invitation(bytea, int) TO wordmobile_app;

-- Droits : lecture seule pour l'application ; l'écriture passe par wm_audit.
GRANT SELECT ON audit_log TO wordmobile_app;
REVOKE ALL ON FUNCTION wm_audit(text, uuid, text, uuid, text, uuid, inet, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wm_audit(text, uuid, text, uuid, text, uuid, inet, text, jsonb) TO wordmobile_app;
REVOKE ALL ON FUNCTION wm_audit_append_only() FROM PUBLIC;
-- CREATE OR REPLACE garde les droits de 0002 ; on les réaffirme quand même.
REVOKE ALL ON FUNCTION wm_login_oidc(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wm_login_oidc(text, text, text, text) TO wordmobile_app;

DO $$
DECLARE r text;
BEGIN
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
            -- Sur Supabase, les nouveaux objets leur sont ouverts par défaut.
            EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', r);
            EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM %I', r);
            EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', r);
        END IF;
    END LOOP;
END
$$;

ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;

-- Les propriétaires lisent le journal de leur équipe ; chacun lit ses
-- propres actions personnelles.
CREATE POLICY audit_read ON audit_log FOR SELECT TO wordmobile_app
    USING (
        (org_id IS NOT NULL AND wm_has_role(org_id, 'owner'))
        OR (org_id IS NULL AND actor_id = wm_current_user())
    );
