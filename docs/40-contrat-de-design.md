# 40. Contrat de design (étape 20)

✅ Existe depuis le 24 décembre 2026. Essayé sur la démo React Native, pas
encore sur un vrai projet.

WordMobile sert à construire la **vraie application** : le code change sans
cesse. Le contrat protège ce qui est fini. Une personne **valide** un écran ;
ensuite, tout changement de code qui l'abîme est repéré avant d'être rendu.

![Un espacement changé dans le code : quatre zones encadrées](captures/contrat.png)

## Le chemin

```mermaid
sequenceDiagram
    autonumber
    actor H as Personne
    participant E as Éditeur (outil Contrat)
    participant S as Serveur WordMobile
    participant CC as Claude Code (vrai projet)
    CC->>S: push_implementation_screenshot
    H->>E: « Valider cet écran »
    E->>S: la capture regardée devient la référence
    CC->>S: get_design_contract
    S-->>CC: références et vérificateur, avec un lien temporaire
    CC->>CC: change le code, reprend les captures, lance check.mjs
    alt un écran validé a changé
        CC->>CC: corrige le code
    else le changement est voulu
        CC->>S: nouvelle capture
        H->>E: « Valider ce nouveau rendu »
    end
```

## L'outil Contrat

- **Valider cet écran** : la dernière capture devient la référence, pour un
  écran et un thème. Si une autre capture arrive entre-temps, rien n'est validé.
- **Cet écran a changé** : zones encadrées sur les deux images, et une demande de
  réparation à copier.
- **Toujours ignorer cette zone** : pour l'heure, une photo, une date.
- **Écrans validés** : la liste, avec ceux dont le design enregistré a changé
  depuis. Ceux-là doivent être appliqués puis validés de nouveau.

## Dans le vrai projet

| Chemin | Contenu | Dans git |
| --- | --- | --- |
| `wordmobile/contract/` | `contract.json`, une image par écran, `check.mjs`, `compare.mjs` | oui |
| `wordmobile/captures/` | Captures du moment, et `.diff.png` en cas d'écart | non |

`node wordmobile/contract/check.mjs` sort avec `0` si tout est identique, `1` si
un écran a changé ou manque, `2` si le contrat est illisible. Il lui faut Node 18
ou plus, sans rien installer.

La capture est prise par l'outil de la techno (`visual_tests` du profil de
cible) : Maestro ou Playwright en React Native, test golden en Flutter. **La
référence doit venir du même outil et du même appareil.**

## Comment deux images sont comparées

L'image est découpée en cases de 16 pixels. Une case a changé si :

| Cas | Règle |
| --- | --- |
| Trait, lettre, icône | au moins 10 pixels nettement différents (plus de 64 sur 255) |
| Teinte d'un fond | 30 % de la case, écart de plus de 5 sur 255 |

Un pixel qui a son semblable à un pixel près n'est pas compté : le lissage des
bords varie d'une machine à l'autre. L'éditeur et le vérificateur utilisent le
même fichier, `compare.mjs`.

Essais sur la démo React Native :

| Changement dans le code | Résultat |
| --- | --- |
| Aucun, nouvelle compilation | identique |
| Prix `59,90 €` devenu `59,80 €` | 1 zone, sur le prix |
| Espacement des cartes, 8 vers 12 points | 4 zones |
| Arrondi des cartes, 12 vers 14 points | **pas vu** : cartes blanches sur un fond presque blanc |

## Choix

| Choix | Pourquoi |
| --- | --- |
| La référence est une capture réelle, pas le dessin | Deux moteurs ne dessinent jamais les mêmes pixels. L'écart avec le dessin se voit dans [Comparer](23-comparer-ecran-reel.md) |
| Aucun outil MCP ne valide | Sinon Claude Code pourrait approuver son propre travail |
| Un vérificateur commun, pas un par techno | Même verdict partout, et toute techno qui produit un PNG convient |
| Références copiées dans le projet | Les tests marchent sans réseau ni compte |

## API

| Route | Accès | Effet |
| --- | --- | --- |
| `GET /v1/projects/{id}/contract` | lecteur | Écrans validés, sans les images |
| `GET .../contract/{écran}/{thème}` | lecteur | L'image de référence |
| `PUT` de la même adresse | éditeur | `{"capture_at": "..."}` : valide cette capture ; `409 capture_changed` si elle a changé |
| `PATCH` de la même adresse | éditeur | `{"ignore": [{x, y, w, h}]}`, 30 zones au plus |
| `DELETE` de la même adresse | éditeur | Retire la validation |
| `GET /v1/contract/{fichier}` | lien `wmc_...` | Un fichier du contrat |

## Sécurité

- **Lien de téléchargement** : 15 minutes, un seul projet, lecture seule,
  empreinte seule en base, 10 au plus par personne. Il cesse de marcher si
  l'accès est retiré.
- **Référence modifiée dans le projet** : refusée, car `contract.json` garde son
  empreinte.
- **Bornes** : 40 écrans validés par projet, 4 Mio par image.
- **Audit** : `screen_contract.validated`, `.changed`, `.deleted`.

## Tests

| Où | Quoi |
| --- | --- |
| `crates/server/contract/check.test.mjs` | Comparaison, lecture des PNG, vérificateur dans un dossier |
| `crates/server/tests/contract.rs` | Validation, droits, liens, règles par ligne |
| `apps/editor/test/contract.test.tsx` | L'outil Contrat |
| `apps/editor/e2e/contract.e2e.mjs` | Le chemin complet, avec la vraie commande |
| CI « Démo React Native » | L'écran de la démo face à ses références |

## Limites connues

- Le lissage du texte dépend de la machine qui prend la capture : le premier
  passage en CI a échoué pour cette seule raison. La démo le fixe avec deux
  options de Chromium (`--font-render-hinting=none`, `--disable-lcd-text`), qui
  ne suffisent qu'avec le Chromium sans interface de Playwright. Un autre outil
  de capture demande toujours la même machine ou le même simulateur.
- **Ce n'est pas un verrou** : qui modifie à la fois l'image et `contract.json`
  passe la vérification du projet. Et un jeton d'API `wm_...` d'éditeur donne
  accès à toute l'API, validation comprise. Connecter Claude Code par OAuth
  l'évite : il n'atteint alors que les outils MCP.
- **Une image fixe** : ni animations, ni bas d'un écran qui défile.
- **Changements très pâles** : voir l'arrondi plus haut.
- **Flutter** : la méthode est décrite dans le profil, pas encore essayée.
- **Écrans générés** : le contrat ne lit pas le code, seulement son résultat.
