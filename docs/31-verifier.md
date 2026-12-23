# 31. Vérifier : mode sombre, tailles d'écran, accessibilité

Un écran beau sur un iPhone 15 en clair peut être coupé sur un petit Android,
ou illisible en sombre. L'onglet **Vérifier** (étape 12) le dit avant que
Claude Code n'écrive le code, et corrige ce qui peut l'être en un clic.

![Un écran sur cinq téléphones : ce qui dépasse est encadré, avec sa correction](captures/verifier.png)

## Ce qui est vérifié

| Sujet | Règle | Correction en un clic |
| --- | --- | --- |
| Contraste, en clair et en sombre | WCAG AA : 4,5 ; 3 pour un grand texte (24 points, ou 18,66 en gras) et une icône | Régler la couleur du thème, à la même teinte |
| Mode sombre | Pas de couleurs sombres, ou une couleur très claire ou très foncée sans version sombre | Créer les couleurs sombres |
| Tailles d'écran | Rien ne dépasse de son conteneur sans pouvoir défiler | Faire défiler, ou suivre la largeur |
| Texte agrandi à 130 % | Même règle, sur 360 et 393 points de large | Aucune : enlever une hauteur fixe |
| Zone à toucher | 44 × 44 points au moins | Agrandir (boutons, champs, icônes) |
| Lecteur d'écran (conseil) | Image sans description, bouton ou icône sans nom, champ sans étiquette | Aucune : c'est à vous de le dire |
| Petit texte (conseil) | Sous 11 points | Aucune |

Tailles : 360 × 640, iPhone SE (375 × 667), iPhone 15 (393 × 852), Pixel 8
(412 × 915), iPhone 16 Pro Max (440 × 956).

![Le même écran en clair et en sombre](captures/verifier-sombre.png)

Tous les écrans du design sont vérifiés, l'écran ouvert d'abord. Le résultat se
met à jour à chaque changement, tant que l'onglet est ouvert. Chaque correction
s'annule avec Ctrl+Z.

## Comment ça marche

Sans IA et sans serveur, tout se passe dans le navigateur.

| Fichier (`apps/editor/src`) | Rôle |
| --- | --- |
| `ui/useCheck.ts` | Affiche chaque écran hors de la vue, à chaque taille et dans chaque thème ; ne refait que les écrans modifiés |
| `check/inspect.ts` | Mesure cet affichage : couleurs vraiment visibles (fonds et opacités compris), boîtes |
| `check/rules.ts` | Règles, sans navigateur : des mesures aux constats |
| `check/color.ts` | Contraste, couleur lisible la plus proche, création du mode sombre |
| `check/fix.ts` | Corrections |
| `ui/CheckPanel.tsx` | L'onglet |

**Régler une couleur** change le token, donc tous les écrans. Pour un texte
posé sur la couleur de marque, soit le texte, soit la marque peut changer : on
garde ce qui laisse le moins de textes illisibles sur l'écran, puis ce qui
change le moins. Corriger le clair ne change pas le sombre.

**Créer les couleurs sombres** ne touche jamais une valeur sombre déjà choisie.
Fonds et textes échangent leur luminosité, les couleurs vives restent, puis
les textes sont ajustés jusqu'à 4,5. C'est un point de départ à régler dans
l'onglet Tokens.

## Choix

- **Format inchangé (0.2)** : les résultats ne sont pas enregistrés, ils se recalculent.
- **44 points partout** : Android demande 48 ; les profils de cible le disent
  déjà à Claude Code, qui agrandit la zone sans changer le dessin.
- Un écran dont le thème est imposé n'est vérifié que dans ce thème.

## Tests

| Tests | Commande |
| --- | --- |
| Couleurs, règles, corrections, onglet (31) | `pnpm --filter @wordmobile/editor test` |
| Bout en bout | `apps/editor/e2e/check.e2e.mjs` : vraies mises en page, toutes les corrections appliquées jusqu'au bout, et aucun problème dans les modèles de départ |

## Limites connues

- Non vérifiés : les textes et couleurs des dessins, diagrammes et graphiques en
  courbe, les icônes de la barre de titre (taille de la zone à toucher), le
  mode paysage, les tablettes, la zone de l'encoche.
- Les mesures utilisent la police installée sur l'ordinateur, sinon une autre : un
  constat limite peut changer d'un ordinateur à l'autre.
- Une correction regarde l'écran ouvert : une couleur réglée pour lui peut
  gêner un autre écran, que l'onglet signale alors.
- Claude Code reçoit le design corrigé, pas la liste des constats.
