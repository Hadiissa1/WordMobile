# 38. Dicter ses demandes à la voix (étape 18)

✅ Existe depuis le 23 décembre 2026. Pas encore essayé avec une vraie voix sur
un vrai téléphone : les tests simulent la reconnaissance vocale et l'API Claude.

Le design s'ouvre sur le téléphone ([document 27](27-apercu-telephone.md)). On
touche le micro, on dit ce qu'on veut, on relit, on envoie : le changement
apparaît sur le téléphone.

![Le téléphone écoute, puis montre le résultat avec un bouton Annuler](captures/dictee.png)

## Le chemin

```mermaid
sequenceDiagram
    actor P as Personne
    participant T as Téléphone
    participant S as Serveur
    participant E as Éditeur ouvert
    participant IA as IA
    P->>E: coche « Accepter les demandes de ce téléphone »
    P->>T: dicte, relit, corrige, envoie
    T->>S: POST /v1/phone-preview/requests (du texte)
    E->>S: lit et prend la demande
    E->>IA: demande ordinaire, avec le compte de la personne
    IA-->>E: proposition vérifiée, appliquée
    E->>S: design à jour, demande terminée
    S-->>T: nouvel écran et « C'est fait »
    P->>T: Annuler, si ça ne va pas
```

| Sur le téléphone | Effet |
| --- | --- |
| Modifier « … » | Change l'écran affiché **sur le téléphone**, même si l'éditeur en montrait un autre |
| Nouvel écran | En crée un, avec le style de l'écran affiché |
| Dicter | Écrit au fur et à mesure ; toucher à nouveau continue à la suite. Écrire au clavier coupe le micro |
| Langue | Français, anglais, arabe, espagnol, allemand, italien, portugais, turc ; celle du navigateur au départ |
| Annuler | Retire le changement, si rien d'autre n'a bougé depuis dans l'éditeur |

Dans l'éditeur, le même micro est dans la barre sous le téléphone et dans
l'onglet **IA**.

## Choix

| Choix | Pourquoi |
| --- | --- |
| Transcription par le navigateur (API Web Speech) | L'API Claude ne reçoit pas de son. Pas de second service, de clé ni de facture en plus, et le son ne passe jamais par WordMobile |
| Toujours relire avant l'envoi | Une phrase mal comprise coûterait une demande et une à deux minutes |
| L'éditeur fait la demande, pas le téléphone | Le lien du QR code n'a pas de compte ; quota, file, vérification et annulation restent les mêmes |
| Pas de relecture un par un ([document 32](32-relire.md)) | On regarde le téléphone, qui montrerait l'ancien écran. Le bouton Annuler la remplace. Rien n'est enregistré dans le projet sans la personne |
| Une demande à la fois | Une demande que l'éditeur n'a pas prise après 15 secondes, ou restée 5 minutes sans suite, laisse la place à la suivante |

## Sécurité et vie privée

| Risque | Règle |
| --- | --- |
| Le lien circule et quelqu'un dépense le quota | **Fermé par défaut**, à cocher à chaque aperçu ; décocher ou arrêter l'aperçu coupe tout de suite |
| Le son part ailleurs | Dit avant la première écoute : selon l'appareil, le navigateur l'envoie à son éditeur (Apple, Google…). WordMobile ne reçoit que le texte |
| Micro resté ouvert | Coupé à l'envoi, à la fermeture et quand la page passe en arrière-plan |
| Texte piégé | Comme une demande tapée : 2 000 caractères, pas de caractère de contrôle, IA sans outil, réponse vérifiée |
| Deux onglets de l'éditeur | Une demande ne se prend qu'une fois |
| Texte gardé | La dernière demande seulement, effacée avec l'aperçu. Dans le journal : l'autorisation et son retrait, jamais le texte |

## Tests

| Où | Quoi |
| --- | --- |
| `crates/server/tests/phone_preview.rs` | Autorisation, une à la fois, prise unique, rôles, nouveau lien refermé |
| `apps/editor/test/voice.test.tsx` | Texte entendu, accord, correction, suivi, annulation, erreurs |
| `apps/editor/e2e/voice.e2e.mjs` | Dans Chromium : autoriser, dicter (voix simulée), voir le changement, annuler |

## Limites connues

- **Vrais téléphones à essayer** : Safari sur iPhone et Chrome sur Android. Les
  répétitions connues de Chrome sur Android sont retirées, d'après leur description.
- **Le micro demande `https`** : l'essai en Wi-Fi avec une adresse `http://` ne
  le permet pas. Le micro du clavier du téléphone, lui, marche partout.
- **Firefox** n'a pas de reconnaissance vocale : le bouton n'apparaît pas, le
  champ de texte reste.
- **L'éditeur doit rester ouvert** sur l'ordinateur.
- **Pas de zone** : depuis le téléphone, on vise un écran entier. Nommer
  l'élément dans la phrase suffit souvent.
