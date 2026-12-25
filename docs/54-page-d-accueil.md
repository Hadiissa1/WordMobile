# La page d'accueil et ses vidéos

`/` ouvre la page d'accueil tant qu'aucun design n'est commencé dans ce navigateur, sinon le studio. `/accueil` l'ouvre toujours, et le logo y ramène. Un retour de connexion (`/?code=…`) va à l'éditeur, qui montre les projets en ligne.

| Partie | Contenu |
|---|---|
| En haut | Ce que fait WordMobile, « Créer mon application » (`/langage`) ou « Reprendre … », « Se connecter » |
| Vidéos | Un lecteur et sept sujets ; rien n'est téléchargé avant de choisir |
| Suite | Ce qu'on obtient, les modèles, « Première visite ? » (l'exemple qui était sous le choix du langage), les questions |

Le code est dans `src/ui/HomePage.tsx` et `src/ui/home.css`. La page ne charge ni le validateur ni, sans connexion passée, le client Supabase.

## Refaire les vidéos

Elles sont filmées sur le vrai éditeur. À refaire quand le studio change d'allure :

```sh
cd apps/editor && npx vite build && npx vite preview &   # http://localhost:4173
node apps/editor/scripts/videos/film.mjs http://localhost:4173 /tmp/prises
python3 apps/editor/scripts/videos/montage.py /tmp/prises apps/editor/public/videos
```

`film.mjs` joue les gestes et prend une image par étape ; `montage.py` ajoute les mouvements, les légendes, le rond rose et le son (ffmpeg, Pillow, NumPy et la police Inter). La musique est écrite note par note dans `son.py` : elle est à nous, sans droits à payer. Un sujet en dernier argument ne refait que lui. Les durées affichées sont dans `VIDEOS` (`HomePage.tsx`).

La fenêtre de Claude ou de ChatGPT n'est pas filmée : la vidéo « ia » montre la demande dans WordMobile, puis un résultat posé dans le design par le script.
