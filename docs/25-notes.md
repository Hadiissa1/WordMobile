# 25. Notes sur les éléments (étape 9)

Certaines choses ne se dessinent pas : « au toucher, ouvrir la fiche »,
« deux lignes au plus ». L'onglet **Notes** permet de les écrire sur l'élément
concerné. Claude Code les reçoit avec l'écran et les applique.

![Onglet Notes : trois notes à faire et leurs pastilles](captures/notes.png)

## Le parcours

```mermaid
sequenceDiagram
    actor P as Personne
    participant E as Éditeur
    participant S as Serveur
    participant CC as Claude Code
    P->>E: note sur un élément, puis Enregistrer
    E->>S: design (avec ses notes)
    CC->>S: get_screen
    S-->>CC: écran + « Notes à appliquer »
    CC-->>P: une ligne par note : fait, ou pourquoi pas
    P->>E: « Réglée », puis Enregistrer
    Note over S,CC: une note réglée n'est plus transmise
```

- **Poser** : sélectionner un élément, écrire, « Ajouter la note »
  (Ctrl+Entrée). Sans sélection, la note vaut pour tout l'écran.
- **Retrouver** : une pastille orange sur l'élément et dans les calques, le
  total dans l'onglet. Les autres écrans qui ont des notes sont listés.
- **Régler, rouvrir, modifier, supprimer** : tout s'annule avec Ctrl+Z.
- L'onglet dit s'il faut encore **enregistrer** ou mettre le design en ligne
  pour que Claude Code reçoive les notes.

C'est la personne qui marque une note réglée, après avoir vérifié. Claude Code
ne peut pas le faire.

## Dans le format

```json
{ "id": "product-1", "type": "card",
  "notes": [{ "text": "Au toucher, ouvrir la fiche du produit." },
            { "text": "Ombre plus légère", "done": true }] }
```

| Règle | Valeur |
| --- | --- |
| Où | Tous les types d'éléments ; sur la racine, la note vaut pour l'écran |
| Nombre | 1 à 20 par élément ; sans note, le champ est absent |
| `text` | 1 à 1 000 caractères |
| `done` | Facultatif, booléen |
| Version | `0.2` ; refusé dans une `0.1` |

Les notes sont **dans le design**, pas dans une table à part. Elles suivent
donc leur élément, s'annulent, s'exportent et passent par le même validateur.

| Quand | Les notes |
| --- | --- |
| L'élément est déplacé ou renommé | le suivent |
| L'élément est dupliqué | restent sur l'original |
| L'élément est supprimé | partent avec lui |
| L'IA restyle l'écran ou la zone | restent telles quelles ; elles ne lui sont pas envoyées |
| Un ancien écran est repris (Historique) | redeviennent celles de cet écran |

## Ce que reçoit Claude Code

`list_screens` donne `open_notes` pour chaque écran. `get_screen` retire les
notes réglées et ajoute au brief :

```text
## Notes à appliquer
...
1. column `page` (tout l'écran) :
   > Garder la barre d'onglets visible quand on défile.
2. card `product-1` :
   > Au toucher, ouvrir la fiche du produit.
```

Si une note contredit le design, la note l'emporte. Au-delà de 100 notes, le
brief renvoie au champ `notes` des éléments.

## Sécurité

Une note est le seul texte du design que Claude Code doit suivre. Or elle peut
venir de tout éditeur du projet. Le brief fixe donc une limite : une note ne
peut demander qu'un changement **d'aspect ou de comportement de son élément**.
Pour toute autre demande (lancer une commande, lire un secret, installer un
paquet...), Claude Code doit refuser et le signaler.

- Chaque note est citée ligne par ligne (`>`), sans caractères de contrôle :
  elle ne peut pas imiter une section du brief.
- Ce n'est pas une garantie absolue : Claude Code garde ses propres demandes
  de permission, et le code produit se relit.
- Mêmes droits que le design : un lecteur ne peut pas enregistrer de note.

## Tests

| Tests | Commande | Ce qui est vérifié |
| --- | --- | --- |
| Conformance (11 cas) | `cargo test -p wordmobile-validator` | Bornes, champs, version ; aussi en WebAssembly et Zod |
| Serveur (3) | `cargo test -p wordmobile-server` | Brief, notes réglées retirées, restyle par l'IA |
| Éditeur (8) | `pnpm --filter @wordmobile/editor test` | Logique, onglet, pastilles, annulation |
| Bout en bout | `pnpm --filter @wordmobile/editor e2e` | Notes écrites dans Chromium, lues par un vrai client MCP |

## Limites connues

- **Pas de discussion** : ni réponses, ni auteur, ni date.
- **Deux personnes en même temps** : comme pour tout le design, le second
  enregistrement signale un conflit.
- **Une variante** garde les notes du jour où elle a été gardée.
