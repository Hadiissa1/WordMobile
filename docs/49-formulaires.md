# Des formulaires qui font vraiment quelque chose

> État : ✅ construit le 24 décembre 2026. Suite du [document 47](47-modeles-complets.md).

« Nouveau contact » ajoute le contact à la liste. L'heure choisie, la personne ouverte ou le montant tapé se lisent sur les pages d'après. Comme le reste ([document 44](44-boutons-et-recherche.md)), cela se lit dans le dessin : le format ne change pas, et l'aperçu et les quatre langages partent du même résultat, `src/model/form.ts`.

## Un formulaire ajoute sa ligne

Un écran ajoute une ligne quand :

- il a au moins un champ, et aucun mot de passe ;
- son nom ou son bouton dit qu'il crée (« Nouveau », « Ajouter », « Créer », « Inviter ») ;
- son bouton principal ramène à la page qui l'a ouvert, et cette page a une liste.

S'il y a plusieurs listes, la ligne va dans celle qui parle de la même chose (« Créer la tâche », « tâches à faire »), sinon dans celle juste au-dessus du bouton qui ouvre le formulaire. Le premier champ est le titre ; les autres champs et les choix font la légende. Sans titre, rien n'est ajouté.

Si les lignes dessinées ouvrent une fiche sans prix (une personne, une tâche, un document), la ligne ajoutée ouvre la sienne : son titre, sa légende et ses initiales y prennent la place de ceux du dessin, et « Écrire » mène à sa propre discussion.

La ligne se cherche, se filtre et se retire. Elle reste après une fermeture. D'un numéro de 12 chiffres ou plus (carte, compte), seuls les quatre derniers sont gardés.

## Une réponse suit

Une page d'après **cite** une réponse quand elle contient, en mots entiers, ce que le dessin montre :

| Dessin | Page d'après |
| --- | --- |
| Le choix de départ : « 9 h 15 » | « Jeudi 12 juin à **9 h 15** » |
| L'exemple dans un champ : « 50,00 € » | « Paul Girard recevra **50,00 €** » |
| L'article de la fiche : « Dr Inès Moreau » | « **Dr Inès Moreau** » |

Le bouton principal garde les réponses, et elles remplacent le texte cité. Un champ laissé vide garde le texte du dessin. Un montant garde sa façon d'être écrit : « 80 » devient « 80,00 € ».

Les pages d'après sont celles que les boutons principaux ouvrent l'une après l'autre, jusqu'à une page à onglets. Une carte qui mène à l'une d'elles avec le même texte suit aussi (« Prochain rendez-vous », à l'accueil). Le panier et les fiches d'articles gardent leurs propres règles.

Pour qu'une réponse suive dans votre design : écrivez dans la page d'après le même texte que le choix de départ ou que l'exemple du champ.

## Dans le code

| | Lignes ajoutées | Réponses |
| --- | --- | --- |
| React Native | `src/added.ts`, `AddedLines` | `src/answers.ts` |
| Flutter | `lib/added.dart`, `AddedLines` | `lib/answers.dart` |
| SwiftUI | `App/Data/Added.swift`, `AddedLines` | `App/Data/Answers.swift` |
| Compose | `data/Added.kt`, `AddedLines` | `data/Answers.kt` |

La fiche d'une ligne ajoutée se lit dans son identifiant (`addedArticle`) : rien de plus n'est gardé.

Ces fichiers ne sont écrits que s'ils servent.

## Vérifications

`e2e/live.mjs` joue un contact ajouté, un rendez-vous pris et un virement, dans l'aperçu et dans l'application React Native. Le contact et le rendez-vous sont joués aussi en Flutter, en Compose et dans le simulateur iPhone. `test/form.test.ts` vérifie les règles et la liste choisie dans chaque modèle.

## Limites

- Dans la fiche d'une ligne ajoutée, les autres textes (description, historique) restent ceux du dessin. Une adresse ou une carte ajoutée ne peut pas être choisie, et une ligne ajoutée à une liste qui vend n'ouvre rien.
- La réponse est gardée dès le premier bouton : revenir en arrière avant de confirmer ne l'efface pas.
- Le prix d'un séjour ne suit pas les dates ni le logement.
- « Déplacer » un rendez-vous rouvre la fiche dessinée, pas celle du soignant choisi.
