# La page d'accueil et ses vidéos

`/` ouvre la page d'accueil tant qu'aucun design n'est commencé dans ce navigateur, sinon le studio. `/accueil` l'ouvre toujours, et le logo y ramène. Un retour de connexion (`/?code=…`) va à l'éditeur, qui montre les projets en ligne.

| Partie | Contenu |
|---|---|
| En haut | Ce que fait WordMobile, « Créer mon application » (`/langage`) ou « Reprendre … », « Se connecter » |
| Vidéos | Un lecteur, un bouton par partie ; rien n'est téléchargé avant de choisir. Toutes les vidéos sont sur [« Pas à pas »](61-pas-a-pas.md) |
| Suite | Ce qu'on obtient, les modèles, « Première visite ? » (l'exemple qui était sous le choix du langage), les questions |

Le code est dans `src/ui/HomePage.tsx` et `src/ui/home.css`. La page ne charge ni le validateur ni, sans connexion passée, le client Supabase.

## Refaire les vidéos

Elles sont filmées sur le vrai éditeur. À refaire quand le studio change d'allure :

```sh
cd apps/editor && npx vite build && npx vite preview &   # http://localhost:4173
node apps/editor/scripts/videos/film.mjs http://localhost:4173 /tmp/prises
python3 apps/editor/scripts/videos/montage.py /tmp/prises apps/editor/public/videos
```

`film.mjs` joue les gestes et prend une image par étape ; `montage.py` ajoute les mouvements, les légendes, le rond rose et le son (ffmpeg, Pillow, NumPy et la police Inter). La musique est écrite note par note dans `son.py` : elle est à nous, sans droits à payer. Un sujet en dernier argument ne refait que lui. Les durées et les étapes affichées sont dans `src/model/videoSteps.json` ([docs/61](61-pas-a-pas.md)).

### « Travailler avec Claude »

Cette vidéo (`claude.mp4`) a son propre montage, dans `scripts/videos/claude`. Elle est aussi dans *Mon espace → Connecteurs* et sous « Avec Claude ou ChatGPT » (`src/ui/HowTo.tsx`). Il faut l'éditeur construit avec `scripts/editor-online.env`, le serveur WordMobile et un jeton :

```sh
cd apps/editor/scripts/videos/claude
WM_TOKEN=wm_… node film.mjs http://localhost:4173 /tmp/claude
node montage.mjs /tmp/claude /tmp/essai 12 40     # seulement les images à 12 s et 40 s
node montage.mjs /tmp/claude ../../../public/videos/claude.mp4
```

`film.html` dessine chaque image à partir de l'instant demandé (`render(t)`) ; les textes et les instants sont en haut du script. Les changements passent vraiment par le connecteur. Seuls la connexion et les panneaux de Claude, marqués « Illustration », sont reconstitués.

### « Envoyer le code sur GitHub »

Même montage que la précédente. Elle est dans *Mon espace → Connecteurs* et dans *Exporter*, tant que GitHub n'est pas relié. Le code envoyé est celui que l'éditeur écrit ; la connexion et GitHub sont simulés (`e2e/fake-github.mjs`), et les pages de GitHub, marquées « Illustration », sont redessinées.

```sh
cd apps/editor/scripts/videos/claude
node ../github/film.mjs http://localhost:4173 /tmp/github
FILM=../github/film.html node montage.mjs /tmp/github ../../../public/videos/github.mp4
```

### Les autres

La fenêtre de Claude ou de ChatGPT n'est pas filmée : la vidéo « ia » montre la demande dans WordMobile, puis un résultat posé dans le design par le script.
