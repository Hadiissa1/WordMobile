# 24. Historique et variantes d'un écran (étape 8)

L'onglet **Historique** de l'éditeur met deux états d'un écran **côte à
côte**, entoure ce qui change et en donne la liste. On peut reprendre un
ancien écran, garder plusieurs propositions pour le même écran, et donner un
nom aux versions importantes.

Tout se fait sans IA : cela ne coûte rien.

![Onglet Historique : la révision 1 face à l'écran en cours](captures/historique.png)

## Révision, version nommée, variante

| | Ce que c'est | Créée par | Gardée |
| --- | --- | --- | --- |
| **Révision** | Tout le design, tel qu'il a été enregistré | Chaque enregistrement en ligne | Les 100 dernières (`KEEP_DESIGN_VERSIONS`) |
| **Version nommée** | Une révision à laquelle on a donné un nom (« avant la refonte ») | Bouton « Nommer » | Tant qu'elle a ce nom ; 50 au plus par projet |
| **Variante** | Une autre proposition pour **un seul écran** | Bouton « Garder l'écran » | Jusqu'à sa suppression ; 50 au plus par projet, 512 Kio chacune |

Les révisions existaient depuis F2 ([document 15](15-serveur-api.md)), sans
écran pour les voir. Le reste arrive avec cette étape.

## Pourquoi les variantes sont hors du design

```mermaid
flowchart LR
    E["Éditeur"] -->|"Enregistrer"| D["Design<br/>un arbre par écran"]
    D --> R["Révisions"]
    E -->|"Garder l'écran"| V["Variantes<br/>tokens + un écran"]
    V -->|"Reprendre cet écran"| E
    R -->|"Reprendre"| E
    D -->|"get_screen (MCP)"| CC["Claude Code"]
```

Claude Code lit toujours **l'écran retenu**, jamais une variante : le format
de design ne change pas et reste simple
([document 10](10-architecture-cible.md#évolution-du-format-v01--v02)). Une
variante est un design complet à un seul écran. Elle passe donc par le même
validateur, et garde les tokens du moment : elle s'affiche toujours comme le
jour où elle a été gardée.

## L'onglet Historique

- **Choisir** une version ou une variante l'affiche à gauche de l'écran en
  cours. « Comparer avec » change l'état de droite : deux variantes peuvent
  donc se comparer entre elles.
- **Couleurs** : vert, ajouté ; rouge en tirets, retiré ; orange, modifié ;
  orange en pointillés, déplacé. Un clic sur un changement montre l'élément
  des deux côtés.
- **Reprendre cet écran** remplace l'écran en cours, et lui seul.
  **Reprendre tout le design** reprend tous les écrans et tous les tokens
  d'une révision. Les deux s'annulent avec Ctrl+Z, et rien ne part en ligne
  avant « Enregistrer ».
- **Supprimer** une variante demande une confirmation : c'est définitif.
- Il faut un **projet en ligne**. Sans compte, annuler / rétablir reste
  disponible pendant la session.

### Reprendre un écran sans abîmer les autres

Les tokens servent à tous les écrans. Quand on reprend un ancien écran :

- un token qui existe encore **garde sa valeur d'aujourd'hui** ;
- un token qui a disparu, et dont l'écran a besoin, **revient** avec son
  ancienne valeur, et le message le nomme ;
- l'écran garde son **id**, donc ses captures et ses variantes.

L'écran repris peut donc avoir d'autres couleurs que l'aperçu de gauche.
L'onglet liste ces tokens avant.

## Comment les changements sont trouvés

La comparaison suit les **ids** des éléments (`apps/editor/src/model/history.ts`).

| Changement | Règle |
| --- | --- |
| Ajouté, retiré | L'id n'est que d'un côté. Un groupe n'est dit qu'une fois, pas élément par élément |
| Déplacé | Autre conteneur, ou autre place parmi ses frères. Seuls les éléments qui ont vraiment bougé sont signalés (plus longue suite restée dans l'ordre) |
| Modifié | Un champ ou un style diffère ; l'ancienne et la nouvelle valeur sont données |
| Tokens | Seulement ceux dont l'écran se sert, et dont la valeur a changé |
| Écran | Nom, appareil, thème |

Un élément dont on change l'id est donc vu comme retiré puis ajouté (sauf la
racine de l'écran, reconnue).

## API

| Route | Accès | Réponse |
| --- | --- | --- |
| `GET /v1/projects/{id}/design/versions?limit=&before=&named=` | lecteur | Révisions sans les documents, avec `author` et `label` |
| `PATCH /v1/projects/{id}/design/versions/{rev}` | éditeur | `{"label": "..."}` ou `{"label": null}` ; `204` ; `409 too_many_named_versions` |
| `GET /v1/projects/{id}/variants` | lecteur | `{ "items": [...] }`, sans les documents |
| `POST /v1/projects/{id}/variants` | éditeur | `{"name": "...", "document": {...}}` ; `201` ; `422 invalid_design` ; `413 variant_too_large` ; `409 too_many_variants` |
| `GET /v1/projects/{id}/variants/{variante}` | lecteur | La variante et son document |
| `DELETE /v1/projects/{id}/variants/{variante}` | éditeur | `204` |

## Sécurité

- **Mêmes droits que le design** : un lecteur voit tout et ne change rien ; un
  projet d'une autre équipe répond « introuvable ». Les règles par ligne de
  PostgreSQL imposent la même chose.
- **Une révision ne se réécrit pas** : le rôle SQL de l'application ne peut
  changer que la colonne `label`. Une variante ne se modifie pas du tout.
- **Bornes** tenues même avec des envois simultanés (verrou).
- **Journal d'audit** : `screen_variant.deleted`.
- Les applications connectées par OAuth (Claude Code) restent limitées à
  `/mcp` : elles ne voient ni les variantes ni l'historique.

## Tests

| Tests | Commande | Ce qui est vérifié |
| --- | --- | --- |
| Serveur (6) | `cargo test -p wordmobile-server --test history` | Version nommée gardée à l'élagage, bornes, variantes refusées, rôles et équipes, règles par ligne |
| Éditeur (14) | `pnpm --filter @wordmobile/editor test` | Changements, reprise et tokens manquants, onglet : comparer, reprendre, annuler, nommer, garder, supprimer |
| Bout en bout | `pnpm --filter @wordmobile/editor e2e` | Vrai serveur : deux révisions comparées, version nommée, variante gardée, écran repris et enregistré |

## Limites connues

- **Pas de variante par l'IA en un clic** : « propose-moi trois variantes » se
  fait à la main (demander un restyle, garder l'écran, annuler, recommencer).
- **Une variante ne se renomme pas et ne se met pas à jour** : en garder une
  nouvelle et supprimer l'ancienne.
- **Changement par changement** : on reprend un écran entier. Accepter ou
  refuser un par un existe pour les changements de l'IA
  ([document 32](32-relire.md)).
- **Place dans la base** : au pire, 50 variantes de 512 Kio et 150 révisions
  par projet. À surveiller sur l'offre gratuite de Supabase.
