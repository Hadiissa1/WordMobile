-- Les photos du projet (docs/56) : importées par la personne, puis posées à
-- l'endroit qu'elle choisit.
--
-- Le design ne garde que leur nom (`"src": "photos/pizza.jpg"`) ; l'image est
-- ici, comme les captures, tant que le stockage d'objets (docs/11) n'existe
-- pas. Le poids d'une photo et leur nombre par projet sont donc bornés.
--
-- Droits : comme le design. Les membres lisent, un éditeur écrit. Le
-- téléphone qui montre un aperçu lit les photos de ce design-là, rien d'autre.

CREATE TABLE project_photos (
    project_id   uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    name         text NOT NULL CHECK (name ~ '^[a-z0-9][a-z0-9-]{0,47}\.(jpg|png)$'),
    image        bytea NOT NULL CHECK (octet_length(image) BETWEEN 1 AND 1048576),
    width        int NOT NULL CHECK (width BETWEEN 1 AND 4096),
    height       int NOT NULL CHECK (height BETWEEN 1 AND 4096),
    -- Empreinte de la photo telle qu'envoyée, avant le retrait des
    -- métadonnées : l'éditeur n'envoie que ce qui a changé.
    sha256       bytea NOT NULL CHECK (octet_length(sha256) = 32),
    uploaded_by  uuid REFERENCES users (id) ON DELETE SET NULL,
    uploaded_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (project_id, name)
);
-- Une photo est déjà compressée : inutile que PostgreSQL essaie encore.
ALTER TABLE project_photos ALTER COLUMN image SET STORAGE EXTERNAL;

ALTER TABLE project_photos ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE, UPDATE (image, width, height, sha256, uploaded_by, uploaded_at)
    ON project_photos TO wordmobile_app;

CREATE POLICY project_photos_read ON project_photos FOR SELECT TO wordmobile_app
    USING (wm_has_role(wm_project_org(project_id), 'viewer'));
CREATE POLICY project_photos_insert ON project_photos FOR INSERT TO wordmobile_app
    WITH CHECK (wm_has_role(wm_project_org(project_id), 'editor')
                AND uploaded_by = wm_current_user());
CREATE POLICY project_photos_update ON project_photos FOR UPDATE TO wordmobile_app
    USING (wm_has_role(wm_project_org(project_id), 'editor'))
    WITH CHECK (wm_has_role(wm_project_org(project_id), 'editor')
                AND uploaded_by = wm_current_user());
CREATE POLICY project_photos_delete ON project_photos FOR DELETE TO wordmobile_app
    USING (wm_has_role(wm_project_org(project_id), 'editor'));

-- Une photo pour le téléphone, avec l'empreinte du secret du QR code. `ended` :
-- le lien ne marche plus ; sans image : le design montré n'utilise pas ce nom.
CREATE FUNCTION wm_phone_photo(hash bytea, photo text)
RETURNS TABLE (ended boolean, image bytea)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT p.id IS NULL, ph.image
      FROM (SELECT wm_phone_preview_id(hash) AS id) v
      LEFT JOIN phone_previews p ON p.id = v.id
      LEFT JOIN project_photos ph
             ON ph.project_id = p.project_id AND ph.name = photo
            AND strpos(p.document::text, '"photos/' || photo || '"') > 0
$$;
REVOKE ALL ON FUNCTION wm_phone_photo(bytea, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wm_phone_photo(bytea, text) TO wordmobile_app;

SELECT wm_close_public_api();
