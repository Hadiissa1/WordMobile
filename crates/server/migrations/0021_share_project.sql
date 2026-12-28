-- Travailler à plusieurs (docs/59) : partager un seul projet, et voir une
-- invitation avant de l'accepter.
--
-- Les droits se donnent toujours par équipe. Un projet se partage donc en
-- changeant d'équipe : les autres projets de la personne restent invisibles
-- pour ceux qu'elle invite. L'application n'a pas le droit de modifier
-- `projects.org_id` : seule la fonction ci-dessous le fait.

-- Déplace un projet. Il faut être propriétaire des deux équipes. `status` :
-- 'moved', 'not_found', 'forbidden', 'same', 'full'.
CREATE FUNCTION wm_move_project(p_project uuid, p_org uuid, max_projects bigint)
RETURNS TABLE (status text, from_org uuid, name text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
#variable_conflict use_column
DECLARE
    old projects%ROWTYPE;
    n bigint;
BEGIN
    SELECT * INTO old FROM projects p WHERE p.id = p_project FOR UPDATE;
    IF NOT FOUND OR wm_org_role(old.org_id) IS NULL OR wm_org_role(p_org) IS NULL THEN
        RETURN QUERY SELECT 'not_found'::text, NULL::uuid, NULL::text;
        RETURN;
    END IF;
    IF NOT (wm_has_role(old.org_id, 'owner') AND wm_has_role(p_org, 'owner')) THEN
        RETURN QUERY SELECT 'forbidden'::text, NULL::uuid, NULL::text;
        RETURN;
    END IF;
    IF old.org_id = p_org THEN
        RETURN QUERY SELECT 'same'::text, old.org_id, old.name;
        RETURN;
    END IF;
    PERFORM wm_lock_org(p_org);
    SELECT count(*) INTO n FROM projects p WHERE p.org_id = p_org;
    IF n >= max_projects THEN
        RETURN QUERY SELECT 'full'::text, NULL::uuid, NULL::text;
        RETURN;
    END IF;
    UPDATE projects SET org_id = p_org WHERE id = p_project;
    -- Le guide de techno de l'équipe, si ce projet s'en sert, le suit.
    INSERT INTO team_targets (org_id, target, profile, updated_by)
    SELECT p_org, t.target, t.profile, wm_current_user()
      FROM team_targets t
      JOIN designs d ON d.project_id = p_project AND d.document->>'target' = t.target
     WHERE t.org_id = old.org_id
    ON CONFLICT (org_id, target) DO NOTHING;
    RETURN QUERY SELECT 'moved'::text, old.org_id, old.name;
END
$$;
REVOKE ALL ON FUNCTION wm_move_project(uuid, uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wm_move_project(uuid, uuid, bigint) TO wordmobile_app;

-- Ce qu'une invitation propose, pour qui en a le lien. Ne change rien. Une
-- invitation réservée à une autre adresse ne dit rien de l'équipe.
CREATE FUNCTION wm_look_invitation(hash bytea)
RETURNS TABLE (status text, org_id uuid, team text, role text, invited_by text, projects text[], project_count bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
#variable_conflict use_column
DECLARE
    me uuid := wm_current_user();
    inv invitations%ROWTYPE;
BEGIN
    IF me IS NULL THEN
        RAISE EXCEPTION 'aucune personne connectée' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO inv FROM invitations i WHERE i.token_hash = hash;
    -- Déjà acceptée par cette personne : elle a rouvert son lien.
    IF inv.accepted_by = me
       AND EXISTS (SELECT 1 FROM memberships m WHERE m.org_id = inv.org_id AND m.user_id = me) THEN
        NULL;
    ELSIF inv.id IS NULL OR inv.revoked_at IS NOT NULL OR inv.accepted_at IS NOT NULL
       OR inv.expires_at <= now() THEN
        RETURN QUERY SELECT 'invalid'::text, NULL::uuid, NULL::text, NULL::text, NULL::text, NULL::text[], NULL::bigint;
        RETURN;
    ELSIF inv.email IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM users u WHERE u.id = me AND lower(u.email) = lower(inv.email)
    ) THEN
        RETURN QUERY SELECT 'email_mismatch'::text, NULL::uuid, NULL::text, NULL::text, NULL::text, NULL::text[], NULL::bigint;
        RETURN;
    END IF;
    RETURN QUERY
        SELECT CASE WHEN EXISTS (SELECT 1 FROM memberships m WHERE m.org_id = inv.org_id AND m.user_id = me)
                    THEN 'already_member' ELSE 'open' END,
               inv.org_id,
               (SELECT o.name FROM organizations o WHERE o.id = inv.org_id),
               inv.role,
               (SELECT u.display_name FROM users u WHERE u.id = inv.created_by),
               ARRAY(SELECT p.name FROM projects p WHERE p.org_id = inv.org_id ORDER BY p.updated_at DESC, p.id LIMIT 5),
               (SELECT count(*) FROM projects p WHERE p.org_id = inv.org_id);
END
$$;
REVOKE ALL ON FUNCTION wm_look_invitation(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wm_look_invitation(bytea) TO wordmobile_app;

SELECT wm_close_public_api();
