# Essai Livraison

L'application React Native (Expo) et son serveur, écrits par WordMobile pour le projet
« Essai Livraison », dessiné depuis ChatGPT et Claude. Gardés ici pour être mis en ligne :
Render suit ce dossier.

| Dossier | En ligne |
| --- | --- |
| `server/` | Service web gratuit `essai-livraison-api`, base Supabase |
| `src/`, `App.tsx` | Site statique, version web de l'application |

Les fichiers sont ceux de l'export, sans retouche, plus les `package-lock.json`. Seul
`render.yaml` est adapté : dossier du serveur, région, certificat public de Supabase.

Le site se construit avec `npm install && npx expo export --platform web` (dossier `dist`) et
`EXPO_PUBLIC_API_URL`, l'adresse du serveur. Le serveur accepte ce site par `ALLOWED_ORIGIN`.

Aucun secret ici : `DATABASE_URL` se donne dans le tableau de bord de Render.
