-- Prendre le rôle `wordmobile_app` quand on n'est pas superutilisateur.
--
-- Depuis PostgreSQL 16, un rôle qui en crée un autre en reçoit
-- l'administration, mais pas le droit de le prendre (`SET ROLE`). C'est le
-- cas du rôle `postgres` de Supabase : la migration 0002 le croyait déjà
-- membre et n'ajoutait rien, puis l'API ne pouvait pas démarrer.
DO $$
DECLARE
    mode text := CASE WHEN current_setting('server_version_num')::int >= 160000
                      THEN 'SET' ELSE 'MEMBER' END;
BEGIN
    IF NOT pg_has_role(current_user, 'wordmobile_app', mode) THEN
        BEGIN
            EXECUTE format('GRANT wordmobile_app TO %I', current_user);
        EXCEPTION WHEN OTHERS THEN
            -- Une autre copie du serveur l'a peut-être fait au même moment.
            IF NOT pg_has_role(current_user, 'wordmobile_app', mode) THEN
                RAISE;
            END IF;
        END;
    END IF;
END
$$;
