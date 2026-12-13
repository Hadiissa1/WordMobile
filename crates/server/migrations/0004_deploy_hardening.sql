-- F5 : durcissement pour l'hébergement sur Supabase.
--
-- Supabase publie automatiquement le schéma `public` par son API REST
-- (PostgREST) aux rôles `anon` et `authenticated`, et leur ouvre par défaut
-- chaque nouvelle table. WordMobile n'utilise pas cette API : tout passe par
-- le serveur Rust. Les migrations 0002 et 0003 retirent déjà ces droits sur
-- les objets existants ; cette fonction le fait aussi pour les objets
-- futurs (droits par défaut), et le serveur la rappelle à chaque démarrage,
-- après les migrations. Sur un PostgreSQL sans ces rôles, elle ne fait rien.

CREATE FUNCTION wm_close_public_api() RETURNS void
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public
AS $$
DECLARE r text; f regprocedure;
BEGIN
    -- Les fonctions encore exécutables par tout le monde (PUBLIC) le
    -- deviennent par le seul rôle de l'application : sinon l'API REST de
    -- Supabase les publierait sous /rpc.
    FOR f IN
        SELECT p.oid::regprocedure
          FROM pg_proc p
          JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public'
           AND EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                        WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE')
    LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO wordmobile_app', f);
    END LOOP;

    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
            EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', r);
            EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM %I', r);
            EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', r);
            -- Objets créés plus tard par le rôle qui migre.
            EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', r);
            EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM %I', r);
            EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', r);
        END IF;
    END LOOP;
    -- Fonctions futures : plus d'exécution par tout le monde par défaut.
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
END
$$;

REVOKE ALL ON FUNCTION wm_close_public_api() FROM PUBLIC;

SELECT wm_close_public_api();
