# Un projet ouvert qui se met à jour tout seul

Quand Claude, ChatGPT ou une autre fenêtre enregistre un changement dans un projet en ligne ouvert dans le studio, il s'y montre tout seul, en quelques secondes. Un message dit quelles pages ont changé ; « Annuler » (Ctrl+Z) ramène l'état d'avant.

## Avec un travail pas encore enregistré

Les deux séries de changements sont réunies à partir de la dernière version commune (`src/model/together.ts`) :

| Ici | En ligne | Résultat |
|---|---|---|
| Une page | Une autre page | Les deux |
| Un élément | Un autre élément de la même page | Les deux |
| Un détail (la couleur d'un bouton) | Un autre détail du même élément (son texte) | Les deux |
| Un détail | Le même détail, autrement | La personne choisit : sa version ou celle en ligne |
| Un élément modifié | Cet élément supprimé | La personne choisit |

Le design réuni passe le validateur avant d'être montré. Ce qui n'était pas enregistré ne l'est toujours pas : il faut encore « Enregistrer ».

## Quand le studio regarde

`src/ui/useOnline.ts` demande `GET /v1/projects/{id}/design?known={révision}` toutes les 5 secondes, et tout de suite quand on revient sur la page. Le serveur ne renvoie le design que s'il a changé. Rien n'est demandé :

- page cachée, ou sans geste depuis dix minutes : le serveur gratuit doit pouvoir dormir ;
- pendant un enregistrement ou la relecture de changements de l'IA ;
- sans projet en ligne.

Un texte en cours d'écriture sur le téléphone n'est jamais interrompu : le changement attend. En cas de panne, les demandes s'espacent jusqu'à une minute, sans message.

## Limite

- Deux ajouts faits en même temps sous le même id, ou un même élément déplacé des deux côtés, demandent un choix.
