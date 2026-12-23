-- Demandes à l'IA sur une zone : `edit` modifie l'élément choisi, contenu
-- compris ; `insert` ajoute un élément à la place choisie (docs/29).
ALTER TABLE ai_jobs DROP CONSTRAINT ai_jobs_kind_check;
ALTER TABLE ai_jobs ADD CONSTRAINT ai_jobs_kind_check
    CHECK (kind IN ('generate', 'restyle', 'edit', 'insert'));
