# 36. Recréer un écran depuis une capture (étape 16)

✅ Existe depuis le 23 décembre 2026. Pas encore essayé avec la vraie API
Claude : les tests utilisent un faux serveur.

Une app te plaît ? Donne sa capture : l'IA en refait un nouvel écran de ton
design. La **disposition** vient de l'image, le **style** (couleurs, police,
arrondis, boutons, cartes) vient de ton projet.

## Dans l'éditeur

Onglet **IA**, « Recréer un écran depuis une capture ».

1. Choisir une image (PNG, JPEG ou WebP), la déposer, ou la coller avec
   `Ctrl+V`. Coller une image dans l'onglet IA passe tout seul dans ce mode.
2. Ajouter une précision si besoin : « garde seulement la liste ». Ce texte
   est facultatif et passe avant les règles ci-dessous.
3. Le nouvel écran s'ouvre, avec la capture d'origine à côté pour comparer.
   **Annuler la proposition** ou `Ctrl+Z` le retire.

Une photo prise au téléphone marche aussi. Une image de moins de 200 pixels de
côté, ou quatre fois plus longue que large, est refusée avant l'envoi.

## Ce qu'on demande à l'IA

| Elle reprend de l'image | Elle reprend du design | Elle laisse de côté |
| --- | --- | --- |
| Blocs, ordre, hiérarchie, proportions, espacements | Couleurs, police, arrondis, ombres, allure des boutons, cartes et champs | Barre d'état, cadre du téléphone, clavier, reflets |
| Sens des textes, dans la langue du design | Tokens existants ; un nouveau seulement si aucun ne convient | Logos, noms de marque, données de vraies personnes |

« Composants » veut dire ici ceux de l'écran ouvert : ouvre d'abord l'écran qui
sert de modèle. Une photo devient un élément `image` sans source. Si l'image ne
montre aucune interface, la demande échoue avec `ai_not_a_screen`.

## Le chemin de l'image

```mermaid
sequenceDiagram
    participant E as Éditeur
    participant A as API Rust
    participant DB as PostgreSQL
    participant C as API Claude
    E->>E: redessine l'image (1568 px au plus, PNG, 3 Mio au plus)
    E->>A: POST /v1/projects/{id}/ai/jobs, kind "recreate", image en base64
    A->>A: vérifie le PNG et retire ses métadonnées
    A->>DB: demande + image, dans la même transaction
    A->>C: image puis consignes (une correction possible)
    C-->>A: écran proposé
    A->>A: mêmes vérifications qu'un écran généré
    A->>DB: résultat ; un déclencheur efface l'image
```

La suite est celle de toute demande à l'IA ([document 20](20-ia.md)) : quotas,
file, validateur, identifiant libre, goûts de la personne.

## Sécurité et vie privée

- L'image est effacée de la base dès que la demande se termine : réussite,
  échec, attente trop longue ou essai interrompu (`migrations/0012_ai_recreate.sql`).
- Elle est redessinée dans le navigateur : ni lieu ni nom d'appareil ne partent.
- Le serveur ne la décode jamais ; il vérifie sa structure (`src/png.rs`).
- Un texte écrit dans l'image est une donnée à mettre en page, pas un ordre.
  L'IA n'a aucun outil et sa réponse passe par le validateur.
- L'image part à l'API Claude : l'éditeur le dit avant l'envoi.

## Tests

| Où | Quoi |
| --- | --- |
| `crates/server/src/ai` | Consignes, ordre image puis texte, identifiant libre |
| `crates/server/tests/ai.rs` | Demande complète, correction, refus, image effacée, isolation |
| `apps/editor/test/capture.test.tsx` | Tailles, poids, collage, panneau |
| `apps/editor/e2e/recreate.e2e.mjs` | Dans Chromium : coller, choisir, recréer, enregistrer |

## Ce qui n'est pas encore fait

- L'essai avec la vraie API Claude, pour juger la ressemblance et régler les consignes.
- Garder les couleurs de la capture, au choix.
- Utiliser les composants du vrai projet importé à l'étape 6 : le format n'a pas
  encore de champ `component`.
- Plusieurs captures d'un coup, ou une page plus longue que l'écran.
- Garder l'origine d'un écran dans le design (`source`).
