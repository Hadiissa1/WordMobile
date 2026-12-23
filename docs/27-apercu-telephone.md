# 27. Aperçu sur téléphone (étape 11)

Un design se juge dans la main. L'éditeur affiche un QR code ; le téléphone
l'ouvre dans son navigateur, sans compte ni application, et suit les
changements en direct.

![À gauche, la fenêtre « Aperçu sur téléphone » et son QR code ; à droite, le téléphone qui montre l'écran](captures/telephone.png)

## Le chemin

```mermaid
sequenceDiagram
    actor P as Personne
    participant E as Éditeur
    participant S as Serveur
    participant T as Téléphone
    P->>E: « Sur téléphone », Afficher le QR code
    E->>S: POST phone-preview (design, écran, thème)
    S-->>E: secret wmp_…, valable 2 heures
    P->>T: vise le QR code
    T->>S: GET /v1/phone-preview
    S-->>T: design
    loop à chaque changement
        E->>S: PUT (0,4 s après la dernière frappe)
        T->>S: GET ?known=3 (chaque seconde)
        S-->>T: nouveau design, ou rien
    end
```

| Sur le téléphone | Effet |
| --- | --- |
| Taille | Réelle : 1 point du design = 1 point du téléphone. L'écran s'adapte à sa largeur, comme la vraie app |
| Toucher un lien | Ouvre l'écran, avec sa transition ([parcours](26-parcours.md)) |
| Bouton `⋮` au bord | Écran précédent, choix d'un écran, écran entier réduit, plein écran (si le navigateur le permet) |
| Changement dans l'éditeur | Visible en une seconde environ ; on reste sur l'écran où l'on est |
| Autre écran ouvert dans l'éditeur, clair ou sombre | Le téléphone suit |
| Micro au bord, si l'éditeur l'accepte | Demander un changement à l'IA ([dictée](38-dictee-vocale.md)) |

Il n'y a **rien à enregistrer** : l'aperçu est à part du design du projet et ne
crée aucune révision. Un design qui a des erreurs n'est pas envoyé ; le
téléphone garde la dernière version juste.

## Sécurité

| Risque | Règle |
| --- | --- |
| Le lien circule | Lecture de **cet aperçu** seulement, sauf si la personne accepte les [demandes du téléphone](38-dictee-vocale.md) ; 2 heures au plus ; « Arrêter l'aperçu » le coupe tout de suite ; en ouvrir un autre coupe l'ancien |
| Le secret fuit par une adresse | Il est après `#` : le navigateur ne l'envoie pas à l'hébergeur de la page. Il part au serveur dans `Authorization`. La base ne garde que son empreinte |
| Qui peut partager | Un éditeur ou un propriétaire. Un rôle retiré, un compte désactivé, un jeton révoqué ou « déconnecter partout » coupent le lien |
| Les notes de travail | Retirées par le serveur avant d'être rangées |
| Un brouillon reste dans la base | Les aperçus expirés sont effacés à la prochaine ouverture d'un aperçu, par n'importe qui |
| Trace | `phone_preview.opened` et `phone_preview.stopped` dans le journal d'audit |

Se déconnecter dans l'éditeur ne coupe pas le lien : arrêter l'aperçu d'abord,
ou attendre sa fin.

## Essayer sur son réseau Wi-Fi

Tant que l'éditeur n'est pas en ligne, `localhost` n'existe que sur
l'ordinateur. Avec l'adresse IP de l'ordinateur (ici `192.168.1.20`) et le
téléphone sur le même Wi-Fi :

```bash
BIND_ADDR=0.0.0.0:8080 CORS_ALLOWED_ORIGINS=http://192.168.1.20:4173 \
  cargo run -p wordmobile-server

VITE_API_URL=http://192.168.1.20:8080 pnpm --filter @wordmobile/editor build
pnpm --filter @wordmobile/editor preview --host 0.0.0.0
```

Puis ouvrir `http://192.168.1.20:4173` **sur l'ordinateur aussi** : le QR code
reprend l'adresse de l'éditeur. Le pare-feu de l'ordinateur doit laisser passer
les ports 4173 et 8080. Ce trajet n'est pas chiffré : à garder pour un réseau de
confiance. Le serveur n'accepte `http://` que pour `localhost` et une adresse IP
privée.

## Mettre en ligne

L'hébergeur de l'éditeur doit servir `index.html` pour `/telephone`, comme pour
`/oauth/consent` ([mise en ligne](16-mise-en-ligne.md)).

## Tests

| Tests | Commande | Ce qui est vérifié |
| --- | --- | --- |
| Serveur (4) | `cargo test -p wordmobile-server --test phone_preview` | Suivi, notes retirées, durée, remplacement, rôles, isolation, coupures |
| Éditeur (6) | `pnpm --filter @wordmobile/editor test` | QR code relu, envois regroupés, coupure et reprise, navigation gardée |
| Bout en bout | `pnpm --filter @wordmobile/editor e2e` | QR code lu à l'écran, ouvert dans un iPhone émulé (Chromium), changement reçu, arrêt |

## Limites connues

- **Pas encore essayé sur un vrai téléphone** : seulement émulé dans Chromium.
  Safari sur iPhone reste à vérifier.
- **Barres du navigateur** : elles prennent de la hauteur. « Écran entier,
  réduit » montre l'écran complet.
- **Recharger l'éditeur** perd le lien : le téléphone garde le dernier design
  reçu ; ouvrir un nouvel aperçu.
- **Lecture chaque seconde**, sans WebSocket : simple et suffisant pour
  quelques téléphones ; à revoir avec le temps réel.
- **Images** : des emplacements, comme dans l'éditeur.
