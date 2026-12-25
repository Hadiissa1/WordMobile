/**
 * Le serveur de l'application, dans `server/` : une petite API (Hono, `pg`), les
 * tables, les articles du design et les réglages de l'hébergement choisi. Le
 * même code pour toutes les technos. Aucun secret n'y est écrit. Voir docs/50.
 */
import { articlesIn } from "../model/article";
import { searchWords } from "../model/behavior";
import { cartIn } from "../model/cart";
import { amountOf, PRICE } from "../model/money";
import { databaseOf, hostingOf, needsOnlineDatabase, type Services } from "../model/services";
import { SUPABASE_CA } from "../model/supabaseCa";
import type { Design } from "../model/types";
import type { CodeFile, GeneratedProject } from "./common";
import { serverKit as KIT } from "./kits";

/* ---------- Les articles ---------- */

export interface Row {
  id: string;
  title: string;
  detail?: string;
  price?: string;
  cents?: number;
  currency?: string;
  image?: string;
}

const CURRENCIES: [RegExp, string][] = [
  [/€|eur/i, "EUR"],
  [/£/, "GBP"],
  [/mad|dh/i, "MAD"],
  [/dzd|da/i, "DZD"],
  [/tnd/i, "TND"],
  [/fcfa/i, "XOF"],
  [/\$|usd/i, "USD"],
];

/** Une commande passée, une facture : un prix, mais rien à vendre. */
export const PAPER = /^(commande|order|facture|invoice|re[çc]u|receipt|r[ée]servation|booking|course|trajet)\b.*\d/i;

/** Tout ce que l'application vend ou présente : fiches, panier et boutons « Ajouter ». */
export function articleRows(design: Design): Row[] {
  const cart = cartIn(design);
  const all = [...articlesIn(design).all.values(), ...(cart ? [...cart.lines, ...[...cart.screens.values()].flatMap((s) => [...s.adds.values()])] : [])];
  const rows = new Map<string, Row>();
  const ids = new Set<string>();
  // Un article sans prix dans une liste peut en avoir un dans le panier.
  for (const a of [...all.filter((x) => x.price), ...all.filter((x) => !x.price)]) {
    const title = a.title.replace(/\s+/g, " ").trim().slice(0, 200);
    const key = title.toLowerCase();
    if (!title || rows.has(key) || PAPER.test(title)) continue;
    const base = searchWords(title).join("-").replace(/[^a-z0-9-]/g, "").slice(0, 60) || "article";
    let id = base;
    for (let n = 2; ids.has(id); n++) id = `${base}-${n}`;
    ids.add(id);
    const price = PRICE.exec(a.price)?.[0].trim();
    const { detail, image } = a as { detail?: string; image?: { src?: string } };
    rows.set(key, {
      id,
      title,
      ...(detail ? { detail } : {}),
      ...(price ? { price, cents: Math.round(amountOf(price) * 100), currency: CURRENCIES.find(([r]) => r.test(price))![1] } : {}),
      ...(image?.src?.startsWith("https://") ? { image: image.src } : {}),
    });
  }
  return [...rows.values()];
}

/** Un texte SQL : l'apostrophe se double, et rien d'autre ne ferme le texte. */
const sql = (s: string | undefined) => (s === undefined ? "null" : `'${s.replace(/\0/g, "").replace(/'/g, "''")}'`);

function seed(rows: Row[], fees: number): string {
  const head = "-- Les articles du design. Peut être relancé : ce que vous avez changé dans la base reste.\n";
  const more = fees ? `-- Ce que le total dessiné compte en plus des articles.\ninsert into fees (id, amount_cents) values ('frais', ${Math.round(fees * 100)}) on conflict do nothing;\n` : "";
  if (!rows.length) return `${head}-- Ce design n'en montre aucun. Exemple :\n-- insert into articles (id, title, price, price_cents, currency) values ('the-vert', 'Thé vert', '4,50 €', 450, 'EUR');\n`;
  const values = rows.map((r, i) => `  (${[sql(r.id), sql(r.title), sql(r.detail), sql(r.price), r.cents ?? "null", sql(r.currency), sql(r.image), i].join(", ")})`);
  return `${head}insert into articles (id, title, detail, price, price_cents, currency, image_url, position) values\n${values.join(",\n")}\non conflict do nothing;\n${more}`;
}

/* ---------- Les réglages ---------- */

/** Le certificat est public : le donner ici évite de le chercher. */
const CA_LINES = `      # Certificat public de Supabase, le même pour tous ses projets : pas un secret.
      - key: DATABASE_CA
        value: |
${SUPABASE_CA.trimEnd().replace(/^/gm, "          ")}
`;

const VERSIONS = { stripe: "23.4.0", hono: "5.0.5", pg: "8.23.1", node: "2.2.0", types: "8.23.1", wrangler: "4.177.0", tsx: "4.23.16", typescript: "5.9.3", nodeTypes: "22.20.8" };

function packageJson(slug: string, { hosting }: Services): string {
  const worker = hosting === "cloudflare";
  const serves = hosting === "docker" || hosting === "render";
  return `${JSON.stringify(
    {
      name: `${slug}-api`,
      version: "1.0.0",
      private: true,
      type: "module",
      ...(worker ? {} : { engines: { node: "22.x" } }),
      scripts: {
        dev: worker ? "wrangler dev" : `tsx watch --env-file=.env ${serves ? "src/index.ts" : "scripts/dev.ts"}`,
        ...(serves ? { build: "tsc", start: "node dist/index.js" } : { deploy: worker ? "wrangler deploy" : "npx vercel@latest deploy --prod" }),
        typecheck: "tsc --noEmit",
        "db:setup": "tsx --env-file=.env scripts/setup.ts",
        photo: "tsx --env-file=.env src/givePhoto.ts",
      },
      dependencies: { ...(serves ? { "@hono/node-server": VERSIONS.node } : {}), hono: VERSIONS.hono, pg: VERSIONS.pg, stripe: VERSIONS.stripe },
      devDependencies: {
        ...(hosting === "vercel" ? { "@hono/node-server": VERSIONS.node } : {}),
        "@types/node": VERSIONS.nodeTypes,
        "@types/pg": VERSIONS.types,
        tsx: VERSIONS.tsx,
        typescript: VERSIONS.typescript,
        ...(worker ? { wrangler: VERSIONS.wrangler } : {}),
      },
    },
    null,
    2,
  )}\n`;
}

const URLS: Record<Services["database"], (hosting: Services["hosting"]) => string[]> = {
  postgresql: () => ["# Adresse de votre base PostgreSQL.", "DATABASE_URL=postgresql://UTILISATEUR:MOT_DE_PASSE@HOTE:5432/BASE"],
  supabase: (hosting) => [
    `# Supabase : bouton « Connect », puis « ${hosting === "vercel" ? "Transaction pooler" : "Session pooler"} ».`,
    `DATABASE_URL=postgresql://postgres.PROJET:MOT_DE_PASSE@HOTE.pooler.supabase.com:${hosting === "vercel" ? 6543 : 5432}/postgres`,
    "# Certificat de la base (Database Settings, SSL Configuration) : collez le fichier entre les guillemets.",
    'DATABASE_CA=""',
  ],
  neon: () => ["# Neon : bouton « Connect », puis copiez l'adresse.", "DATABASE_URL=postgresql://UTILISATEUR:MOT_DE_PASSE@HOTE.neon.tech/BASE?sslmode=verify-full"],
};

/** Render et Vercel disent au serveur son adresse publique ; ailleurs, on la donne. */
const knowsItself = (s: Services) => s.hosting === "render" || s.hosting === "vercel";

function env(s: Services): string {
  const bundled = s.database === "postgresql" && s.hosting === "docker";
  return [
    "# Copiez ce fichier en .env et remplissez-le. .env ne doit jamais aller sur GitHub.",
    ...(bundled
      ? ["# Choisissez un long mot de passe, en lettres et en chiffres, et mettez le même aux deux endroits.", "POSTGRES_PASSWORD=", "# Pour lancer le serveur sans Docker, avec la base de Docker.", "DATABASE_URL=postgresql://app:MOT_DE_PASSE@localhost:5432/app"]
      : URLS[s.database](s.hosting)),
    ...(s.hosting === "cloudflare" ? ["# Cloudflare lit son adresse dans wrangler.jsonc. Cette ligne sert à « npm run dev ».", "CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE=postgresql://UTILISATEUR:MOT_DE_PASSE@HOTE:5432/BASE"] : ["# Adresse de la version web de l'application, s'il y en a une.", "ALLOWED_ORIGIN="]),
    "# Paiement par carte (étape 5 du README). Vide : les commandes sont enregistrées, à encaisser vous-même.",
    "STRIPE_SECRET_KEY=",
    "STRIPE_WEBHOOK_SECRET=",
    "# E-mails de mot de passe oublié (étape 6 du README). EMAIL_SERVICE : brevo ou resend.",
    "EMAIL_SERVICE=",
    "EMAIL_KEY=",
    'EMAIL_FROM=""',
    ...(knowsItself(s) ? [] : ["# Adresse publique de ce serveur, mise dans ces e-mails.", "PUBLIC_URL="]),
    ...(s.hosting === "docker" ? ["# Derrière un relais (Caddy, nginx) : l'en-tête où il écrit l'adresse du visiteur, comme X-Real-IP.", "CLIENT_IP_HEADER="] : []),
    "",
  ].join("\n");
}

const DATABASE_STEPS: Record<Services["database"], string> = {
  postgresql: "Créez une base vide et gardez son adresse.",
  supabase: "Créez un projet sur https://supabase.com/dashboard. Le bouton **Connect** donne l'adresse de la base ; **Database Settings > SSL Configuration** donne son certificat.",
  neon: "Créez un projet sur https://console.neon.tech. Le bouton **Connect** donne l'adresse de la base.",
};

const HOSTING_STEPS: Record<Services["hosting"], (s: Services) => string> = {
  vercel: (s) => `1. Envoyez le projet sur GitHub, puis importez-le sur https://vercel.com/new avec **Root Directory** : \`server\`.
2. Ajoutez \`DATABASE_URL\`${s.database === "supabase" ? " et `DATABASE_CA`" : ""} dans **Environment Variables**, puis lancez le déploiement.

Sans GitHub : \`npm run deploy\` depuis ce dossier.`,
  cloudflare: () => `1. \`npx wrangler login\`
2. Dans le tableau de bord Cloudflare, ouvrez **Hyperdrive** et créez une configuration avec l'adresse de la base. Le mot de passe reste chez Cloudflare.
3. Copiez l'identifiant donné à la place de \`ID_HYPERDRIVE\` dans \`wrangler.jsonc\`.
4. \`npm run deploy\``,
  render: (s) => `1. Envoyez le projet sur GitHub. \`render.yaml\`, à sa racine, décrit le serveur.
2. Sur https://dashboard.render.com, choisissez **New > Blueprint** puis ce dépôt.
3. Render demande \`DATABASE_URL\` : collez-la là, pas dans le dépôt.${s.database === "supabase" ? " Le certificat public de Supabase (`DATABASE_CA`) est déjà dans `render.yaml`." : ""}`,
  docker: () => `\`\`\`sh
docker compose up -d --build
\`\`\`

Le serveur répond sur http://localhost:3000. En ligne, mettez devant lui un serveur
web avec HTTPS : les téléphones refusent une adresse \`http://\`.`,
};

/** Où chaque techno lit l'adresse du serveur, et ses fichiers qui lui parlent. */
const LINKS: Record<GeneratedProject["target"], { how: string; catalog: string; orders: string; fees: string }> = {
  "react-native": {
    how: `Dans le dossier de l'application, créez un fichier \`.env\` avec l'adresse du serveur, puis relancez Expo :

\`\`\`
EXPO_PUBLIC_API_URL=https://votre-serveur
\`\`\``,
    catalog: "src/catalog.ts",
    orders: "src/api.ts",
    fees: "src/cartItems.ts",
  },
  flutter: {
    how: `Donnez l'adresse du serveur au lancement, et de même à \`flutter build\` :

\`\`\`sh
flutter run --dart-define=API_URL=https://votre-serveur
\`\`\`

Pour la version Android à publier, ajoutez aussi l'accès à Internet dans
\`android/app/src/main/AndroidManifest.xml\`, au-dessus de \`<application\` :

\`\`\`xml
<uses-permission android:name="android.permission.INTERNET" />
\`\`\`

Si vos clients choisissent une photo de profil, ajoutez dans \`ios/Runner/Info.plist\` :

\`\`\`xml
<key>NSPhotoLibraryUsageDescription</key>
<string>Pour choisir votre photo de profil.</string>
\`\`\``,
    catalog: "lib/catalog.dart",
    orders: "lib/orders.dart",
    fees: "lib/cart_items.dart",
  },
  "jetpack-compose": {
    how: `Dans l'application, écrivez l'adresse du serveur dans \`data/ServerAddress.kt\`, puis relancez-la :

\`\`\`kotlin
const val SERVER_ADDRESS = "https://votre-serveur"
\`\`\`

Pendant le travail, l'émulateur Android joint le serveur de votre ordinateur à
\`http://10.0.2.2:3000\`. L'application publiée n'accepte que \`https://\`.`,
    catalog: "data/Catalog.kt",
    orders: "data/Orders.kt",
    fees: "data/CartItems.kt",
  },
  swiftui: {
    how: `Dans Xcode, écrivez l'adresse du serveur dans \`App/Data/ServerAddress.swift\`, puis relancez l'application :

\`\`\`swift
let serverAddress = "https://votre-serveur"
\`\`\`

Pendant le travail, le simulateur joint le serveur de votre Mac à \`http://localhost:3000\`.`,
    catalog: "App/Data/Catalog.swift",
    orders: "App/Data/Orders.swift",
    fees: "App/Data/CartItems.swift",
  },
};

/** Ce que l'application demande au serveur une fois reliée. */
function calls(design: Design, rows: Row[], app: GeneratedProject): string[] {
  const { catalog, orders } = LINKS[app.target];
  return [
    ...(app.files.some((f) => f.path.endsWith(catalog))
      ? [
          `Les écrans montrent alors les articles de la base (\`${catalog}\`) : changez un
nom, un prix ou une photo dans la table \`articles\`, ajoutez une ligne, ou mettez
\`available\` à \`false\`, et l'application suit à sa prochaine ouverture. Pour un prix,
changez \`price\` et \`price_cents\` : c'est \`price_cents\` qui compte.`,
        ]
      : []),
    ...(rows.some((r) => r.price) && cartIn(design) ? [`Le bouton qui paie envoie la commande (\`${orders}\`).`] : []),
  ];
}

/** Où se donnent les réglages du serveur. */
const secretPlace = (s: Services) =>
  s.hosting === "cloudflare" ? "avec \`npx wrangler secret put\`, un par un" : s.hosting === "docker" ? "dans \`.env\`" : `dans les variables d'environnement de ${hostingOf(s.hosting).name}`;

function readme(design: Design, s: Services, rows: Row[], app: GeneratedProject): string {
  const bundled = s.database === "postgresql" && s.hosting === "docker";
  const linked = calls(design, rows, app);
  const name = design.project.replace(/\s+/g, " ");
  return `# Serveur de ${name}

Écrit par WordMobile avec l'application : base **${databaseOf(s.database).name}**, hébergement **${hostingOf(s.hosting).name}**.

| Adresse | Ce qu'elle fait |
| --- | --- |
| \`GET /health\` | Le serveur et la base répondent |
| \`GET /articles\`, \`GET /articles/:id\` | Les articles en vente |
| \`POST /orders\`, \`GET /orders/:id\` | Enregistre une commande, avec les prix de la base ; dit où en est son paiement |
| \`POST /payments/webhook\` | Reçoit les avis de paiement de Stripe |
| \`POST /account\`, \`GET /account\`, \`DELETE /account\` | Crée un compte, le lit avec ses commandes, l'efface |
| \`POST /session\`, \`DELETE /session\` | Connecte, déconnecte |
| \`PUT /account/photo\`, \`DELETE /account/photo\` | Garde la photo de profil du client, l'enlève |
| \`GET /photos/:id\` | Une photo de profil ou d'article |
| \`POST /password/forgot\`, \`/password\` | Envoie un lien de mot de passe oublié ; la page où il mène |

## 1. La base

${bundled ? "Docker la crée avec ses tables au premier démarrage. Copiez `.env.example` en `.env` et choisissez son mot de passe." : `${DATABASE_STEPS[s.database]}${needsOnlineDatabase(s) ? ` ${hostingOf(s.hosting).name} doit pouvoir la joindre par Internet : une base restée sur votre ordinateur ne suffit pas.` : ""} Puis :

\`\`\`sh
npm install
cp .env.example .env   # remplissez-le
npm run db:setup       # crée les tables et y met ${rows.length} article${rows.length > 1 ? "s" : ""}
\`\`\``}

## 2. L'essayer

${bundled ? "`docker compose up --build`, puis ouvrez http://localhost:3000/articles." : `\`npm run dev\`, puis ouvrez http://localhost:${s.hosting === "cloudflare" ? 8787 : 3000}/articles.`}

## 3. Le mettre en ligne

${HOSTING_STEPS[s.hosting](s)}

## 4. Le relier à l'application

${
  linked.length
    ? `${LINKS[app.target].how}

${linked.join("\n\n")}

Sans cette adresse, l'application marche seule, comme dans WordMobile.`
    : "L'application n'appelle pas encore ce serveur : ses écrans gardent les données du design. Les adresses ci-dessus sont prêtes à être appelées."
}

## 5. Encaisser par carte

Le client paie sur la page de Stripe, puis revient dans l'application. Aucun numéro de
carte ne passe par ce serveur. Vérifiez d'abord que Stripe ouvre des comptes dans votre
pays : https://stripe.com/global.

1. Dans le tableau de bord de Stripe, en **mode test**, copiez la clé secrète (\`sk_test_…\`)
   dans \`STRIPE_SECRET_KEY\`, ${s.hosting === "cloudflare" ? "avec \`npx wrangler secret put STRIPE_SECRET_KEY\`" : secretPlace(s)}. Jamais dans le code.
2. Ajoutez un webhook vers \`https://votre-serveur/payments/webhook\`, avec les événements
   \`checkout.session.completed\`, \`checkout.session.expired\`,
   \`checkout.session.async_payment_succeeded\` et \`checkout.session.async_payment_failed\`.
   Mettez son secret (\`whsec_…\`) dans \`STRIPE_WEBHOOK_SECRET\`.
3. Payez avec la carte d'essai \`4242 4242 4242 4242\`. La commande passe à « paid ».
4. Pour de vrais paiements, remplacez les deux valeurs par celles du mode réel.

Sans ces réglages, une commande est enregistrée « pending », à encaisser vous-même.
Un contenu numérique vendu dans une application iPhone ou Android doit en général passer
par le paiement d'Apple ou de Google : cette page convient aux objets et aux services réels.

## 6. Mot de passe oublié

Le client écrit son e-mail dans l'application et reçoit un lien vers une page de ce serveur,
où il choisit un nouveau mot de passe. Il faut un compte chez un service d'envoi d'e-mails :

| Service | Clé | Expéditeur |
| --- | --- | --- |
| Brevo, https://www.brevo.com | Une clé API | Une adresse vérifiée chez eux |
| Resend, https://resend.com | Une clé API | Une adresse d'un domaine à vous, vérifié chez eux |

Donnez ces réglages ${secretPlace(s)} :

- \`EMAIL_SERVICE\` : \`brevo\` ou \`resend\`
- \`EMAIL_KEY\` : la clé API. Jamais dans le code.
- \`EMAIL_FROM\` : \`${name.replace(/[`"<>]/g, "")} <bonjour@votre-domaine>\`
${knowsItself(s) ? "" : "- \`PUBLIC_URL\` : l'adresse publique de ce serveur, comme \`https://votre-serveur\`\n"}
Sans eux, l'application répond que l'envoi d'e-mails n'est pas prêt. Si un e-mail ne part pas,
la raison est dans les journaux du serveur.

## 7. Les photos

Un client connecté touche ses initiales, sur la page de son compte, pour choisir sa photo.
L'application la réduit, et la base la garde.

Pour donner une photo à un article (JPEG, PNG ou WebP, 1 Mo au plus) :

\`\`\`sh
${bundled ? 'docker compose run --rm -v "$PWD/photo.jpg:/photo" api node dist/givePhoto.js "Nom de l\'article" /photo' : 'npm run photo -- "Nom de l\'article" photo.jpg'}
\`\`\`

La photo est publiée telle quelle : enlevez-en d'abord le lieu de prise de vue, que les
téléphones y écrivent souvent. Vous pouvez aussi mettre l'adresse \`https://\` d'une image dans
\`image_url\`, dans la table \`articles\`.

## À savoir

- Les commandes sont dans les tables \`orders\` et \`order_lines\`. Un client connecté ne voit que les siennes.
- La colonne \`details\` de \`orders\` garde ce que le client a répondu en commandant : nom, adresse,
  téléphone, consigne. Sans nom ni adresse, une commande qui les demande est refusée. Ce sont des
  données personnelles : une fois la commande livrée, passez-la à « shipped », et effacez-les quand
  vous n'en avez plus besoin (\`update orders set details = '[]' where …\`).
- **N'envoyez que les commandes « paid »**, ou « pending » si vous encaissez à la livraison.
  « unpaid » et « expired » ne sont pas payées ; « processing » attend un virement.
- Un remboursement se fait dans Stripe.
- Les mots de passe sont gardés en empreinte (scrypt). Dix essais ratés bloquent un
  compte un quart d'heure. Un lien de mot de passe oublié sert une fois, pendant 30 minutes, et
  un client en reçoit trois par heure au plus.
- Le total compte les articles et la table \`fees\` (livraison, service), remplie depuis le
  dessin.${rows.length ? ` Si vous changez ces frais, changez aussi \`fees\` dans \`${LINKS[app.target].fees}\` de l'application.` : ""}
- Un même visiteur envoie 20 commandes au plus en dix minutes, crée dix comptes par heure, essaie
  30 connexions en dix minutes. Au-delà, le serveur répond 429. Ces limites se règlent dans
  \`src/limits.ts\` ; le compte est dans la table \`visits\`, effacée au fil du temps.${s.hosting === "docker" ? `
- Derrière un relais (Caddy, nginx), donnez dans \`CLIENT_IP_HEADER\` l'en-tête où il écrit
  l'adresse du visiteur, comme \`X-Real-IP\`. Sans lui, tous les clients comptent ensemble.` : ""}
- Ces limites arrêtent une personne ou un robot, pas une attaque venue de milliers
  d'adresses : celle-là s'arrête chez l'hébergeur.
`;
}

/** Les fichiers du serveur, et `render.yaml` à la racine du projet. */
export function serverFiles(design: Design, s: Services, app: GeneratedProject): CodeFile[] {
  const rows = articleRows(design);
  const { hosting } = s;
  const file = (path: string, content: string): CodeFile => ({ path: `server/${path}`, content });
  const named = (kit: string) => KIT[kit].replace("__SLUG__", app.slug);
  const serves = hosting === "docker" || hosting === "render";
  return [
    file("README.md", readme(design, s, rows, app)),
    file("package.json", packageJson(app.slug, s)),
    file("tsconfig.json", KIT["tsconfig.kit.json"]),
    file(".gitignore", KIT.gitignore),
    file(".env.example", env(s)),
    file("db/schema.sql", KIT["db/schema.sql"]),
    file("db/seed.sql", seed(rows, cartIn(design)?.fees ?? 0)),
    file("scripts/setup.ts", KIT["scripts/setup.ts"]),
    file("src/app.ts", KIT["src/app.ts"]),
    file("src/accounts.ts", KIT["src/accounts.ts"]),
    file("src/email.ts", KIT["src/email.ts"]),
    file("src/passwords.ts", KIT["src/passwords.ts"]),
    file("src/givePhoto.ts", KIT["src/givePhoto.ts"]),
    file("src/limits.ts", KIT["src/limits.ts"]),
    file("src/orders.ts", KIT["src/orders.ts"]),
    file("src/payments.ts", KIT["src/payments.ts"]),
    file("src/photos.ts", KIT["src/photos.ts"]),
    file("src/pool.ts", KIT["src/pool.ts"]),
    file("src/db.ts", hosting === "cloudflare" ? KIT["cloudflare/db.ts"] : KIT["node/db.ts"].replace("__MAX__", hosting === "vercel" ? "3" : "10")),
    file("src/visitor.ts", KIT[`visitor/${hosting}.ts`]),
    file("src/index.ts", serves ? KIT["node/serve.ts"] : hosting === "vercel" ? KIT["vercel/index.ts"] : "export { default } from './app.js';\n"),
    ...(hosting === "vercel" ? [file("scripts/dev.ts", KIT["node/serve.ts"].replace("./app.js", "../src/app.js"))] : []),
    ...(hosting === "cloudflare" ? [file("wrangler.jsonc", named("cloudflare/wrangler.jsonc"))] : []),
    ...(hosting === "docker"
      ? [file("Dockerfile", KIT["docker/Dockerfile"]), file(".dockerignore", KIT["docker/dockerignore"]), file("compose.yaml", KIT[`docker/compose.${s.database === "postgresql" ? "postgres" : "remote"}.yaml`])]
      : []),
    ...(hosting === "render" ? [{ path: "render.yaml", content: named("render/render.yaml").replace("__CA__\n", s.database === "supabase" ? CA_LINES : "") }] : []),
  ];
}
