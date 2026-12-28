# L'espace client

`/espace` réunit ce qui appartient à une personne : ses projets, ses connecteurs, l'activité et son compte. On y va par « Mon espace », depuis la page d'accueil, le panneau « Projets en ligne » et le bouton rond du studio.

| Partie | Ce qu'on y fait |
|---|---|
| Projets | Voir la première page de chaque projet, chercher, ouvrir, renommer, copier, télécharger le fichier, supprimer (avec confirmation) |
| Équipe | Partager un projet, choisir les droits, retirer quelqu'un ([travailler à plusieurs](59-travailler-a-plusieurs.md)) |
| Connecteurs | Voir si Claude, ChatGPT et Claude Code sont reliés, les relier en suivant les étapes, retirer un accès |
| Activité | Lire ce qui a changé, quand, et si une application reliée l'a fait |
| Compte | Changer son nom affiché, choisir le jour ou la nuit, se déconnecter ici ou partout |

Sans connexion, la page propose de se connecter, montre le design gardé dans ce navigateur et un **espace d'exemple** : `/espace?exemple`. Celui-ci est inventé (`src/ui/exampleAccount.ts`), n'appelle aucun serveur et n'enregistre rien.

## Le soleil et la lune

L'interrupteur « Mode nuit » change WordMobile, jamais les écrans dessinés : une application claire reste claire. Le choix est gardé sur l'appareil (`localStorage`, `wordmobile.appearance`), et `public/apparence.js` l'applique avant le premier affichage, pour éviter un éclair blanc. Les couleurs sont des variables dans `editor.css` ; une nouvelle couleur de l'interface doit y avoir sa valeur de nuit.

## Bon à savoir

- **Copier** reprend le design, le code écrit à la main, les données d'exemple et les photos. Si une étape échoue, la copie commencée est retirée.
- **Renommer** change aussi le nom du design quand il portait celui du projet.
- **Ouvrir** passe par `/?projet=<id>`. Le studio demande avant de remplacer un design qui n'est gardé que dans ce navigateur.
- **Retirer un accès** empêche l'application de le renouveler ; le jeton en cours vit encore une heure au plus ([le serveur MCP](18-serveur-mcp.md)).

## Limites

- GitHub n'est pas relié en permanence : le jeton est demandé à chaque envoi et n'est pas gardé.
- Supprimer son compte n'est pas encore possible.

## Essais

`test/space.test.tsx` et `e2e/space.e2e.mjs` (vrai serveur). La vidéo se filme avec la scène `espace` de `scripts/videos/film.mjs`.
