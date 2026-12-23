-- Étape 15 : mémoire du style, ce que chaque personne accepte et refuse dans
-- les propositions de l'IA (docs/35).
--
-- Une ligne = une leçon : « sur un bouton, coins en pilule, accepté ». Jamais
-- de texte, de couleur exacte ni d'identifiant d'élément : `family` et `trait`
-- viennent d'une liste fermée, vérifiée par le serveur. Les préférences sont
-- calculées à la lecture ; oublier, c'est effacer des lignes.
--
-- La mémoire appartient à la personne, pas à l'équipe : personne d'autre ne
-- la lit, pas même un propriétaire.

CREATE TABLE style_lessons (
    user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    -- Un clic « Accepter » ou « Refuser » ; choisi par l'éditeur, qui
    -- l'efface si le clic est annulé.
    decision_id uuid NOT NULL,
    -- La proposition relue : ses leçons ne comptent que pour une voix.
    review_id   uuid NOT NULL,
    family      text NOT NULL CHECK (family ~ '^[a-z]{1,20}$'),
    trait       text NOT NULL CHECK (trait ~ '^[a-z]{1,20}-[A-Za-z]{1,20}$'),
    accepted    boolean NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, decision_id, family, trait)
);
CREATE INDEX style_lessons_recent_idx ON style_lessons (user_id, created_at DESC);

ALTER TABLE style_lessons ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON style_lessons TO wordmobile_app;

CREATE POLICY style_lessons_read ON style_lessons FOR SELECT TO wordmobile_app
    USING (user_id = wm_current_user());
CREATE POLICY style_lessons_insert ON style_lessons FOR INSERT TO wordmobile_app
    WITH CHECK (user_id = wm_current_user());
CREATE POLICY style_lessons_delete ON style_lessons FOR DELETE TO wordmobile_app
    USING (user_id = wm_current_user());

SELECT wm_close_public_api();
