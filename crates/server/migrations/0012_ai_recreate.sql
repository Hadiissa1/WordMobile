-- Étape 16 : recréer un écran à partir d'une capture (docs/36).
--
-- L'image attend avec sa demande, puis s'efface dès que la demande se
-- termine, réussie ou non : elle peut montrer l'application de quelqu'un
-- d'autre ou des données personnelles.
ALTER TABLE ai_jobs DROP CONSTRAINT ai_jobs_kind_check;
ALTER TABLE ai_jobs ADD CONSTRAINT ai_jobs_kind_check
    CHECK (kind IN ('generate', 'restyle', 'edit', 'insert', 'recreate'));
ALTER TABLE ai_jobs ADD COLUMN image bytea
    CHECK (image IS NULL OR (kind = 'recreate' AND octet_length(image) <= 3145728));

-- Joint l'image à la demande que la personne vient de créer, dans la même
-- transaction : aucun worker ne peut encore l'avoir prise.
CREATE FUNCTION wm_ai_attach_image(p_job uuid, p_image bytea) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
    UPDATE ai_jobs
       SET image = p_image
     WHERE id = p_job AND user_id = wm_current_user()
       AND kind = 'recreate' AND status = 'queued' AND image IS NULL;
    RETURN FOUND;
END
$$;

-- L'image d'une demande en cours, pour le worker qui l'a prise.
CREATE FUNCTION wm_ai_image(p_job uuid) RETURNS bytea
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
    PERFORM wm_ai_worker_only();
    RETURN (SELECT j.image FROM ai_jobs j WHERE j.id = p_job AND j.status = 'running');
END
$$;

-- Un déclencheur, pour couvrir toutes les fins : réponse, échec, attente trop
-- longue, essai interrompu.
CREATE FUNCTION wm_ai_drop_image() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    NEW.image := NULL;
    RETURN NEW;
END
$$;
CREATE TRIGGER ai_jobs_drop_image BEFORE UPDATE ON ai_jobs
    FOR EACH ROW WHEN (NEW.status IN ('done', 'failed') AND NEW.image IS NOT NULL)
    EXECUTE FUNCTION wm_ai_drop_image();

REVOKE ALL ON FUNCTION wm_ai_attach_image(uuid, bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION wm_ai_image(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION wm_ai_drop_image() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wm_ai_attach_image(uuid, bytea) TO wordmobile_app;
GRANT EXECUTE ON FUNCTION wm_ai_image(uuid) TO wordmobile_app;

SELECT wm_close_public_api();
