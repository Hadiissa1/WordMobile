-- Étape 4 : demandes à l'IA (générer un écran, restyler un écran ou une zone).
--
-- Principe :
--
-- - chaque demande devient une **tâche** dans `ai_jobs`. Cette table sert de
--   file d'attente durable : un serveur qui redémarre ne perd rien, et
--   plusieurs copies du serveur se partagent les tâches sans doublon
--   (`FOR UPDATE SKIP LOCKED`) ;
-- - la personne ne peut pas écrire dans la table : elle passe par
--   `wm_ai_enqueue()`, qui vérifie son rôle (éditeur au moins) et les quotas
--   du jour (par personne et par équipe) sous verrou, donc sans course ;
-- - chacun ne lit que **ses propres** demandes (le texte de la demande lui
--   appartient) ;
-- - les fonctions des workers (`wm_ai_claim`, `wm_ai_finish`,
--   `wm_ai_maintenance`) refusent de tourner au nom d'une personne : une
--   requête HTTP, qui a toujours une personne connectée, ne peut pas s'en
--   servir pour terminer la tâche d'un autre ;
-- - une tâche porte un numéro d'essai : un worker en retard (bail expiré,
--   tâche reprise par un autre) ne peut plus écrire son résultat.

CREATE TABLE ai_jobs (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id    uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    org_id        uuid NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
    user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    kind          text NOT NULL CHECK (kind IN ('generate', 'restyle')),
    status        text NOT NULL DEFAULT 'queued'
                  CHECK (status IN ('queued', 'running', 'done', 'failed')),
    -- Demande : texte, écran de contexte, zone éventuelle (≤ 512 Kio).
    request       jsonb NOT NULL
                  CHECK (jsonb_typeof(request) = 'object' AND pg_column_size(request) <= 524288),
    -- Proposition de l'IA (morceau de design + explications), si réussie.
    result        jsonb CHECK (result IS NULL OR pg_column_size(result) <= 1048576),
    error_code    text CHECK (error_code ~ '^[a-z_]{1,40}$'),
    -- Problèmes restants (validateur) si l'IA n'a pas su faire un design valide.
    error_issues  jsonb CHECK (error_issues IS NULL OR pg_column_size(error_issues) <= 65536),
    attempts      int NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 10),
    lease_until   timestamptz,
    model         text CHECK (char_length(model) <= 100),
    input_tokens  int CHECK (input_tokens >= 0),
    output_tokens int CHECK (output_tokens >= 0),
    created_at    timestamptz NOT NULL DEFAULT now(),
    started_at    timestamptz,
    finished_at   timestamptz,
    CHECK ((status = 'done') = (result IS NOT NULL)),
    CHECK ((status = 'failed') = (error_code IS NOT NULL))
);
CREATE INDEX ai_jobs_queue_idx ON ai_jobs (created_at) WHERE status IN ('queued', 'running');
CREATE INDEX ai_jobs_user_idx ON ai_jobs (user_id, created_at DESC);
CREATE INDEX ai_jobs_org_idx ON ai_jobs (org_id, created_at DESC);

-- Erreurs qui ne coûtent rien (l'IA n'a pas répondu) : pas comptées dans
-- les quotas.
CREATE FUNCTION wm_ai_counts(err text) RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path = pg_catalog, public
AS $$ SELECT err IS NULL OR err NOT IN ('ai_unavailable', 'ai_expired', 'ai_interrupted', 'ai_misconfigured') $$;

-- Ajoute une demande au nom de la personne de la transaction.
-- `status` : ok, not_found, forbidden, user_quota, org_quota, too_many_pending.
CREATE FUNCTION wm_ai_enqueue(
    p_project uuid,
    p_kind text,
    p_request jsonb,
    p_user_daily int,
    p_org_daily int,
    p_max_pending int
) RETURNS TABLE (status text, job_id uuid, used_today int)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
#variable_conflict use_column
DECLARE
    me uuid := wm_current_user();
    org uuid;
    role text;
    n_user int;
    n_org int;
    n_pending int;
    jid uuid;
BEGIN
    IF me IS NULL THEN
        RAISE EXCEPTION 'aucune personne connectée' USING ERRCODE = '42501';
    END IF;
    SELECT p.org_id INTO org FROM projects p WHERE p.id = p_project;
    IF org IS NULL THEN
        RETURN QUERY SELECT 'not_found'::text, NULL::uuid, NULL::int;
        RETURN;
    END IF;
    role := wm_org_role(org);
    IF role IS NULL THEN
        RETURN QUERY SELECT 'not_found'::text, NULL::uuid, NULL::int;
        RETURN;
    END IF;
    IF wm_role_rank(role) < wm_role_rank('editor') THEN
        RETURN QUERY SELECT 'forbidden'::text, NULL::uuid, NULL::int;
        RETURN;
    END IF;
    -- Un seul comptage à la fois par personne puis par équipe (toujours dans
    -- cet ordre) : deux demandes simultanées ne dépassent pas un quota ensemble.
    PERFORM pg_advisory_xact_lock(hashtextextended('wm_ai_user:' || me::text, 0));
    PERFORM wm_lock_org(org);
    SELECT count(*) INTO n_org FROM ai_jobs j
     WHERE j.org_id = org AND j.created_at >= date_trunc('day', now())
       AND wm_ai_counts(j.error_code);
    -- Les demandes de la personne dans toutes ses équipes comptent.
    SELECT count(*) FILTER (WHERE wm_ai_counts(j.error_code)),
           count(*) FILTER (WHERE j.status IN ('queued', 'running'))
      INTO n_user, n_pending
      FROM ai_jobs j
     WHERE j.user_id = me AND j.created_at >= date_trunc('day', now());
    IF n_pending >= p_max_pending THEN
        RETURN QUERY SELECT 'too_many_pending'::text, NULL::uuid, n_user;
        RETURN;
    END IF;
    IF n_user >= p_user_daily THEN
        RETURN QUERY SELECT 'user_quota'::text, NULL::uuid, n_user;
        RETURN;
    END IF;
    IF n_org >= p_org_daily THEN
        RETURN QUERY SELECT 'org_quota'::text, NULL::uuid, n_user;
        RETURN;
    END IF;
    INSERT INTO ai_jobs (project_id, org_id, user_id, kind, request)
    VALUES (p_project, org, me, p_kind, p_request)
    RETURNING id INTO jid;
    RETURN QUERY SELECT 'ok'::text, jid, n_user + 1;
END
$$;

-- Demandes du jour de la personne (pour afficher « 3 sur 30 »).
CREATE FUNCTION wm_ai_used_today() RETURNS int
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT count(*)::int FROM ai_jobs j
     WHERE j.user_id = wm_current_user()
       AND j.created_at >= date_trunc('day', now())
       AND wm_ai_counts(j.error_code)
$$;

CREATE FUNCTION wm_ai_worker_only() RETURNS void
LANGUAGE plpgsql STABLE
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF wm_current_user() IS NOT NULL THEN
        RAISE EXCEPTION 'réservé aux workers IA' USING ERRCODE = '42501';
    END IF;
END
$$;

-- Prend la plus ancienne tâche en attente (ou dont le bail a expiré) et la
-- réserve pour `p_lease_secs` secondes.
CREATE FUNCTION wm_ai_claim(p_lease_secs int, p_max_attempts int)
RETURNS TABLE (id uuid, user_id uuid, project_id uuid, kind text, request jsonb, attempts int)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
#variable_conflict use_column
BEGIN
    PERFORM wm_ai_worker_only();
    RETURN QUERY
    UPDATE ai_jobs j
       SET status = 'running',
           attempts = j.attempts + 1,
           lease_until = now() + make_interval(secs => p_lease_secs),
           started_at = coalesce(j.started_at, now())
     WHERE j.id = (
            SELECT q.id FROM ai_jobs q
             WHERE (q.status = 'queued' OR (q.status = 'running' AND q.lease_until < now()))
               AND q.attempts < p_max_attempts
             ORDER BY q.created_at
             FOR UPDATE SKIP LOCKED
             LIMIT 1)
    RETURNING j.id, j.user_id, j.project_id, j.kind, j.request, j.attempts;
END
$$;

-- Écrit le résultat d'un essai. Renvoie faux si la tâche a été reprise
-- entre-temps (l'essai en retard n'écrit rien).
CREATE FUNCTION wm_ai_finish(
    p_job uuid,
    p_attempt int,
    p_result jsonb,
    p_error_code text,
    p_error_issues jsonb,
    p_model text,
    p_input_tokens int,
    p_output_tokens int
) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
    PERFORM wm_ai_worker_only();
    UPDATE ai_jobs
       SET status = CASE WHEN p_error_code IS NULL THEN 'done' ELSE 'failed' END,
           result = CASE WHEN p_error_code IS NULL THEN p_result END,
           error_code = p_error_code,
           error_issues = p_error_issues,
           model = p_model,
           input_tokens = p_input_tokens,
           output_tokens = p_output_tokens,
           lease_until = NULL,
           finished_at = now()
     WHERE id = p_job AND status = 'running' AND attempts = p_attempt;
    RETURN FOUND;
END
$$;

-- Ménage périodique : demandes trop vieilles pour être encore attendues,
-- essais interrompus sans reprise possible, historique de plus de
-- `p_keep_days` jours.
CREATE FUNCTION wm_ai_maintenance(p_queue_ttl_secs int, p_max_attempts int, p_keep_days int)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
    PERFORM wm_ai_worker_only();
    UPDATE ai_jobs
       SET status = 'failed', error_code = 'ai_expired', finished_at = now()
     WHERE status = 'queued'
       AND created_at < now() - make_interval(secs => p_queue_ttl_secs);
    UPDATE ai_jobs
       SET status = 'failed', error_code = 'ai_interrupted', lease_until = NULL, finished_at = now()
     WHERE status = 'running' AND lease_until < now() AND attempts >= p_max_attempts;
    DELETE FROM ai_jobs
     WHERE status IN ('done', 'failed')
       AND created_at < now() - make_interval(days => p_keep_days);
END
$$;

ALTER TABLE ai_jobs ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON ai_jobs TO wordmobile_app;

-- Chacun lit ses propres demandes, et seulement dans une équipe dont il
-- est encore membre.
CREATE POLICY ai_jobs_read ON ai_jobs FOR SELECT TO wordmobile_app
    USING (user_id = wm_current_user() AND wm_org_role(org_id) IS NOT NULL);

REVOKE ALL ON FUNCTION wm_ai_counts(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION wm_ai_worker_only() FROM PUBLIC;
REVOKE ALL ON FUNCTION wm_ai_enqueue(uuid, text, jsonb, int, int, int) FROM PUBLIC;
REVOKE ALL ON FUNCTION wm_ai_used_today() FROM PUBLIC;
REVOKE ALL ON FUNCTION wm_ai_claim(int, int) FROM PUBLIC;
REVOKE ALL ON FUNCTION wm_ai_finish(uuid, int, jsonb, text, jsonb, text, int, int) FROM PUBLIC;
REVOKE ALL ON FUNCTION wm_ai_maintenance(int, int, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wm_ai_counts(text) TO wordmobile_app;
GRANT EXECUTE ON FUNCTION wm_ai_worker_only() TO wordmobile_app;
GRANT EXECUTE ON FUNCTION wm_ai_enqueue(uuid, text, jsonb, int, int, int) TO wordmobile_app;
GRANT EXECUTE ON FUNCTION wm_ai_used_today() TO wordmobile_app;
GRANT EXECUTE ON FUNCTION wm_ai_claim(int, int) TO wordmobile_app;
GRANT EXECUTE ON FUNCTION wm_ai_finish(uuid, int, jsonb, text, jsonb, text, int, int) TO wordmobile_app;
GRANT EXECUTE ON FUNCTION wm_ai_maintenance(int, int, int) TO wordmobile_app;

SELECT wm_close_public_api();
