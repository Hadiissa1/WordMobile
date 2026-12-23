# 32. Relire les changements de l'IA (étape 13)

Quand l'IA restyle ou modifie un écran, elle touche souvent à plusieurs choses
à la fois. L'onglet **Relire** les montre comme les révisions de Word : ce qui
arrive est surligné, ce qui part est barré, et on accepte ou refuse **un par
un**.

![Onglet Relire : l'ancien titre barré, le nouveau, une image ajoutée, un bouton retiré](captures/relire.png)

## Le parcours

1. Dans **✦ IA**, demander un restyle ou une modification. « Relire les
   changements un par un » est coché ; décoché, la proposition s'applique d'un
   coup, comme avant.
2. L'onglet **Relire** s'ouvre, avec le nombre de changements. Si l'on
   travaillait déjà dans un autre onglet, un message l'annonce seulement.
3. Au centre : **Avec les marques**, **Avant** ou **Tout accepté**. Un clic
   sur l'écran désigne le changement dans la liste.
4. **Accepter** ou **Refuser** : tout, un élément, ou un seul point (le texte
   mais pas la couleur). Chaque décision s'annule avec Ctrl+Z.

Un nouvel écran et un ajout à une place choisie forment un seul bloc : ils
s'appliquent directement, avec « Garder » ou « Annuler la proposition ».

## Où vivent les changements proposés

**Hors du design.** Le format ne change pas (`0.2`). Tant que rien n'est
accepté, le design enregistré, Claude Code, l'aperçu sur téléphone et l'export
ne voient pas la proposition.

Elle est gardée dans le brouillon du navigateur, à côté du design : recharger
la page ne la perd pas.

```mermaid
flowchart LR
    IA["Proposition de l'IA"] --> R["Relecture<br/>avant + après"]
    R -->|"Accepter"| D["Design"]
    R -->|"Refuser"| X["Oublié"]
    D -->|"Enregistrer"| S["Serveur"] --> CC["Claude Code"]
```

## Comment ça marche

Le code est dans `apps/editor/src/model/review.ts` (logique) et
`apps/editor/src/ui/ReviewPanel.tsx` (onglet).

Une relecture garde deux arbres : l'écran **avant** et l'écran **proposé**.
Leur différence, trouvée par les ids comme dans
l'[historique](24-historique-et-variantes.md), est la liste des changements.
Accepter recopie un changement dans le design et dans « avant » ; refuser remet
l'ancien état dans « proposé ». Quand les deux arbres sont égaux, c'est fini.

| Situation | Ce qui se passe |
| --- | --- |
| Le changement dépend d'un autre (un texte rangé dans une carte proposée) | L'autre suit, et un message le dit |
| On modifie l'écran à la main pendant la relecture | Ces retouches restent et ne sont pas prises pour des changements de l'IA |
| On a supprimé un élément que l'IA voulait changer | Ce changement disparaît de la liste |
| L'IA propose de nouvelles couleurs | Seules celles dont un changement accepté se sert entrent dans le thème |
| L'IA retire un élément qui a une note ou un lien | La liste le signale avant d'accepter |
| Un changement seul rendrait le design invalide | Il est refusé avec la raison ; rien n'est modifié |
| Une relecture attend déjà sur l'écran | Pas de nouvelle demande de restyle ou de modification avant de l'avoir finie |

Colonnes et lignes d'un tableau, nœuds et liens d'un diagramme, onglets et
onglet actif : ces champs n'ont de sens qu'ensemble et comptent pour un seul
changement.

## Tests

| Tests | Commande | Ce qui est vérifié |
| --- | --- | --- |
| Logique (15) | `pnpm --filter @wordmobile/editor test` | 1 500 paires d'écrans tirées au hasard : tout accepter donne la proposition, tout refuser rend l'original, dans n'importe quel ordre ; 600 relectures avec retouches à la main |
| Onglet (5) | idem | Marques, décisions, annulation, brouillon, demande bloquée |
| Bout en bout | `pnpm --filter @wordmobile/editor e2e` | Vrai serveur et faux Claude : accepter une partie, refuser le reste, recharger, enregistrer |

## Limites connues

- **Seulement les changements de l'IA.** Les modifications faites à la main ne
  sont pas suivies ; l'onglet Historique les compare à une ancienne révision.
- **Pas partagée** : une relecture reste dans le navigateur de la personne qui
  a fait la demande.
- **Un élément déplacé** est entouré à sa nouvelle place, pas à l'ancienne
  (l'affichage « Avant » la montre).
- Ce qu'on accepte ou refuse nourrit la [mémoire du style](35-memoire-du-style.md) (étape 15).
