-- Étape 17 : créer un écran depuis un prompt trouvé ailleurs (docs/37).
--
-- Le texte importé est rangé dans `request`, à part de la demande : il suit
-- les mêmes règles (lu par son auteur seul, effacé avec la demande).
ALTER TABLE ai_jobs DROP CONSTRAINT ai_jobs_kind_check;
ALTER TABLE ai_jobs ADD CONSTRAINT ai_jobs_kind_check
    CHECK (kind IN ('generate', 'restyle', 'edit', 'insert', 'recreate', 'import'));
