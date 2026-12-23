-- Étape 18 : dicter une demande depuis le téléphone (docs/38).
--
-- Le lien du QR code reste en lecture seule tant que la personne n'a pas
-- autorisé les demandes dans l'éditeur. Autorisé, il peut déposer **un texte**
-- à la fois ; l'éditeur ouvert le prend, le passe à l'IA avec le compte de la
-- personne, puis écrit ici où il en est. Aucun son n'arrive jamais au serveur.

ALTER TABLE phone_previews
    ADD COLUMN accepts_requests boolean NOT NULL DEFAULT false,
    ADD COLUMN request_id      uuid,
    ADD COLUMN request_kind    text CHECK (request_kind IN ('generate', 'edit', 'undo')),
    ADD COLUMN request_prompt  text CHECK (char_length(request_prompt) <= 2000),
    -- Écran affiché sur le téléphone.
    ADD COLUMN request_screen  text,
    ADD COLUMN request_status  text CHECK (request_status IN ('sent', 'working', 'done', 'failed')),
    -- Pourquoi la demande a échoué.
    ADD COLUMN request_message text CHECK (char_length(request_message) <= 500),
    ADD COLUMN request_at      timestamptz,
    ADD CHECK (num_nulls(request_id, request_kind, request_prompt, request_screen, request_status, request_at) IN (0, 6));

-- L'aperçu que donne un secret, s'il est encore bon (règles de la migration 0009).
CREATE FUNCTION wm_phone_preview_id(hash bytea) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT p.id
      FROM phone_previews p
      JOIN users u ON u.id = p.user_id AND u.disabled_at IS NULL
      JOIN projects pr ON pr.id = p.project_id
      JOIN memberships m ON m.org_id = pr.org_id AND m.user_id = p.user_id
                        AND m.role IN ('owner', 'editor')
      LEFT JOIN api_tokens a ON a.id = p.api_token_id
     WHERE p.token_hash = hash AND p.expires_at > now()
       AND CASE WHEN p.api_token_id IS NULL
                THEN u.sessions_revoked_at IS NULL OR u.sessions_revoked_at < p.created_at
                ELSE a.revoked_at IS NULL AND a.expires_at > now() END
$$;

DROP FUNCTION wm_phone_preview(bytea, bigint);
CREATE FUNCTION wm_phone_preview(hash bytea, known bigint)
RETURNS TABLE (revision bigint, document jsonb, screen_id text, theme text, expires_at timestamptz,
               accepts_requests boolean, request_id uuid, request_kind text, request_status text,
               request_message text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
#variable_conflict use_column
DECLARE
    v uuid := wm_phone_preview_id(hash);
BEGIN
    IF v IS NULL THEN
        RETURN;
    END IF;
    -- Au plus une écriture toutes les 5 secondes.
    UPDATE phone_previews p SET seen_at = now()
     WHERE p.id = v AND (p.seen_at IS NULL OR p.seen_at < now() - interval '5 seconds');
    RETURN QUERY
        SELECT p.revision, CASE WHEN p.revision IS DISTINCT FROM known THEN p.document END,
               p.screen_id, p.theme, p.expires_at, p.accepts_requests,
               p.request_id, p.request_kind, p.request_status, p.request_message
          FROM phone_previews p WHERE p.id = v;
END
$$;

-- Dépose une demande. `status` : `ok`, `ended` (lien fini), `not_allowed`,
-- `unknown_screen` ou `busy`. Une demande que personne n'a prise, ou restée
-- sans suite (éditeur fermé), laisse la place à la suivante.
CREATE FUNCTION wm_phone_request(hash bytea, kind text, prompt text, screen text)
RETURNS TABLE (status text, id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
#variable_conflict use_column
DECLARE
    v uuid := wm_phone_preview_id(hash);
    p phone_previews;
    new_id uuid := gen_random_uuid();
BEGIN
    SELECT * INTO p FROM phone_previews t WHERE t.id = v FOR UPDATE;
    IF NOT FOUND THEN
        RETURN QUERY SELECT 'ended', NULL::uuid; RETURN;
    END IF;
    IF NOT p.accepts_requests THEN
        RETURN QUERY SELECT 'not_allowed', NULL::uuid; RETURN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p.document -> 'screens') s
                    WHERE s ->> 'id' = screen) THEN
        RETURN QUERY SELECT 'unknown_screen', NULL::uuid; RETURN;
    END IF;
    IF (p.request_status = 'sent' AND p.request_at > now() - interval '15 seconds')
       OR (p.request_status = 'working' AND p.request_at > now() - interval '5 minutes') THEN
        RETURN QUERY SELECT 'busy', NULL::uuid; RETURN;
    END IF;
    UPDATE phone_previews t
       SET request_id = new_id, request_kind = kind, request_prompt = prompt,
           request_screen = screen, request_status = 'sent', request_message = NULL,
           request_at = now()
     WHERE t.id = v;
    RETURN QUERY SELECT 'ok', new_id;
END
$$;

SELECT wm_close_public_api();
