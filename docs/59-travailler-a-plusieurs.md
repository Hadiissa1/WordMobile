# Travailler à plusieurs

On partage un projet depuis l'[espace client](58-espace-client.md) : « Partager » dans le menu du projet, ou « Inviter quelqu'un » dans la partie « Équipe ». WordMobile donne un lien, à envoyer soi-même. La personne se connecte, voit qui l'invite et sur quel projet, puis accepte ou refuse.

| Droits | Ce que la personne peut faire |
|---|---|
| Peut modifier (`editor`) | Dessiner et enregistrer |
| Peut regarder (`viewer`) | Ouvrir et essayer, sans enregistrer en ligne |
| Propriétaire (`owner`) | Tout, y compris inviter, retirer et supprimer. Se donne ensuite, dans « Équipe », avec une confirmation |

À deux dans le même projet, les changements se réunissent comme avec Claude ou ChatGPT : voir [un projet à jour tout seul](57-projet-a-jour.md).

## Un seul projet, pas les autres

Les droits se donnent par équipe. L'équipe personnelle, créée avec le compte, reste privée : partager un de ses projets le déplace dans une équipe à son nom (`POST /v1/projects/{id}/move`), puis l'invitation est créée dans celle-ci. « Arrêter de partager » le ramène, et l'accès des autres cesse à la demande suivante.

L'équipe personnelle est la première de `GET /v1/orgs`, rangé par date d'arrivée. Une application reliée (Claude, ChatGPT) y crée ses projets quand on ne lui dit pas d'équipe.

## Le lien

- Il sert une fois et dure sept jours. Il s'annule dans « Équipe ».
- Avec une adresse e-mail, il ne marche que pour la personne connectée avec cette adresse, vérifiée.
- Le secret est après le `#` : le navigateur ne l'envoie à aucun serveur. Il est retiré de l'adresse à l'ouverture, et gardé dans le navigateur le temps de se connecter.
- Une invitation réservée à quelqu'un d'autre ne dit rien de l'équipe.

## Limites

- WordMobile n'envoie pas l'invitation par e-mail.
- On ne voit pas qui est dans le projet en ce moment.
- Vingt équipes au plus par propriétaire, donc une vingtaine de projets partagés séparément.

## Essais

`tests/accounts.rs` (serveur), `test/space.test.tsx`, et `e2e/team.e2e.mjs` avec deux vrais comptes. La vidéo se filme avec la scène `equipe` de `scripts/videos/film.mjs`.
