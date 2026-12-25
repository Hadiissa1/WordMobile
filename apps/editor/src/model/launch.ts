/**
 * Mettre l'application en ligne, étape par étape, selon la base et
 * l'hébergement choisis. Chaque étape se fait depuis un navigateur, téléphone
 * compris, tant que l'hébergeur le permet. Aucun mot de passe ne passe par
 * WordMobile. Voir docs/53-mise-en-ligne.md.
 */
import { SUPABASE_CA } from "./supabaseCa";
import { databaseOf, hostingOf, type Services } from "./services";

export interface LaunchCopy {
  label: string;
  text: string;
}
export interface LaunchStep {
  id: "code" | "database" | "tables" | "server" | "check" | "app" | "web" | "pay";
  title: string;
  /** Les gestes, dans l'ordre. */
  todo: string[];
  links?: { label: string; url: string }[];
  copies?: LaunchCopy[];
  /** Ce qu'il faut savoir avant de commencer. */
  warning?: string;
  /** L'application marche sans cette étape. */
  optional?: boolean;
}

export interface LaunchInput {
  services: Services;
  /** Techno du code écrit. */
  target: string;
  /** Fichiers écrits, pour les tables à copier. */
  files: { path: string; content: string }[];
  /** Adresse du serveur, une fois connue. */
  address: string;
}

/** L'adresse d'un serveur en ligne, sans rien après le nom ; `null` si ce n'en est pas une. */
export function serverAddress(text: string): string | null {
  const said = text.trim();
  try {
    const url = new URL(/^[a-z]+:\/\//i.test(said) ? said : `https://${said}`);
    return url.protocol === "https:" && url.hostname.includes(".") && !url.username && !url.password ? url.origin : null;
  } catch {
    return null;
  }
}

const SECRET = "Le mot de passe de la base se colle seulement chez votre hébergeur. Ne l'écrivez ni dans WordMobile, ni dans une conversation, ni sur GitHub.";

function database({ database, hosting }: Services): LaunchStep {
  const base = { id: "database", title: `Créer la base ${databaseOf(database).name}` } as const;
  if (database === "supabase")
    return {
      ...base,
      todo: ["Ouvrez Supabase et connectez-vous.", "Créez un projet : un nom, un mot de passe fort et la région la plus proche de vos clients.", "Gardez ce mot de passe dans un endroit sûr : Supabase ne le montre plus ensuite."],
      links: [{ label: "Créer le projet Supabase", url: "https://supabase.com/dashboard/new" }],
      warning: SECRET,
    };
  if (database === "neon")
    return { ...base, todo: ["Ouvrez Neon et connectez-vous.", "Créez un projet : un nom et la région la plus proche de vos clients."], links: [{ label: "Ouvrir Neon", url: "https://console.neon.tech" }], warning: SECRET };
  return hosting === "docker"
    ? { ...base, todo: ["Dans le dossier server/, copiez .env.example en .env.", "Choisissez le mot de passe de la base et écrivez-le dans .env. Docker crée la base au premier démarrage."], warning: "Le fichier .env reste sur votre machine : ne l'envoyez pas sur GitHub." }
    : { ...base, todo: ["Créez une base PostgreSQL vide chez l'hébergeur de votre choix.", "Vérifiez qu'elle accepte les connexions venues d'Internet, et gardez son adresse."], warning: SECRET };
}

function tables({ database }: Services, sql: string): LaunchStep {
  const base = { id: "tables", title: "Créer les tables et les articles", copies: [{ label: "Copier les tables", text: sql }] } as const;
  const end = "Vous pouvez recommencer sans risque : rien n'est effacé.";
  if (database === "supabase")
    return { ...base, copies: [...base.copies], todo: ["Copiez les tables avec le bouton ci-dessous.", "Ouvrez l'éditeur SQL de Supabase, dans votre nouveau projet.", "Collez, puis touchez « Run ». Si Supabase demande une confirmation, acceptez.", end], links: [{ label: "Ouvrir l'éditeur SQL", url: "https://supabase.com/dashboard/project/_/sql/new" }] };
  if (database === "neon") return { ...base, copies: [...base.copies], todo: ["Copiez les tables avec le bouton ci-dessous.", "Dans Neon, ouvrez votre projet, puis « SQL Editor ».", "Collez, puis touchez « Run ».", end], links: [{ label: "Ouvrir Neon", url: "https://console.neon.tech" }] };
  return { ...base, copies: [...base.copies], todo: ["Copiez les tables avec le bouton ci-dessous.", "Collez-les dans l'outil SQL de votre base, puis lancez-les.", end] };
}

/** Où se copie l'adresse de la base. */
function databaseUrl({ database, hosting }: Services): string {
  if (database === "supabase")
    return `Dans Supabase, touchez « Connect », puis « ${hosting === "vercel" ? "Transaction pooler" : "Session pooler"} ». Copiez l'adresse et remplacez [YOUR-PASSWORD] par votre mot de passe.`;
  if (database === "neon") return "Dans Neon, touchez « Connect » et copiez l'adresse.";
  return "Prenez l'adresse de votre base : postgresql://utilisateur:mot-de-passe@hôte:5432/base.";
}

function server(services: Services): LaunchStep {
  const { hosting } = services;
  const base = { id: "server", title: `Mettre le serveur sur ${hostingOf(hosting).name}` } as const;
  const supabase = services.database === "supabase";
  switch (hosting) {
    case "render":
      return {
        ...base,
        todo: ["Ouvrez Render et connectez-vous avec GitHub.", "Touchez « New », puis « Blueprint », et choisissez le dépôt de votre application.", `Render demande DATABASE_URL. ${databaseUrl(services)}`, "Collez-la dans Render, puis lancez. Attendez « Live », quelques minutes."],
        links: [{ label: "Ouvrir Render", url: "https://dashboard.render.com" }],
        warning: `${SECRET} Avec l'offre gratuite, le serveur s'endort : la première demande peut prendre une minute.`,
      };
    case "vercel":
      return {
        ...base,
        todo: [
          "Ouvrez Vercel, connectez-vous avec GitHub et importez le dépôt de votre application.",
          "Dans « Root Directory », choisissez server.",
          `Dans « Environment Variables », ajoutez DATABASE_URL. ${databaseUrl(services)}`,
          ...(supabase ? ["Ajoutez aussi DATABASE_CA, avec le certificat à copier ci-dessous."] : []),
          "Touchez « Deploy ».",
        ],
        links: [{ label: "Importer dans Vercel", url: "https://vercel.com/new" }],
        ...(supabase ? { copies: [{ label: "Copier le certificat", text: SUPABASE_CA }] } : {}),
        warning: `${SECRET} L'offre gratuite de Vercel est réservée à un usage personnel, sans vente.`,
      };
    case "cloudflare":
      return {
        ...base,
        todo: [
          `Dans Cloudflare, ouvrez « Hyperdrive » et créez une configuration avec l'adresse de la base. ${databaseUrl(services)}`,
          "Copiez l'identifiant donné. Dans votre dépôt GitHub, ouvrez server/wrangler.jsonc et mettez-le à la place de ID_HYPERDRIVE.",
          "Dans « Workers & Pages », créez une application depuis ce dépôt, avec server comme dossier racine.",
        ],
        links: [{ label: "Ouvrir Cloudflare", url: "https://dash.cloudflare.com" }],
        warning: SECRET,
      };
    case "docker":
      return {
        ...base,
        title: "Lancer le serveur avec Docker",
        todo: [...(services.database === "postgresql" ? [] : [`Dans server/.env, écrivez DATABASE_URL. ${databaseUrl(services)}`]), "Sur votre serveur, dans le dossier server/, lancez la commande ci-dessous.", "Mettez devant lui un serveur web avec HTTPS (Caddy, nginx) : les téléphones refusent une adresse http://."],
        copies: [{ label: "Copier la commande", text: "docker compose up -d --build" }],
        warning: "Cette étape demande un ordinateur ou un serveur à vous, et un terminal.",
      };
  }
}

function app(target: string, address: string): LaunchStep {
  const at = address || "https://votre-serveur";
  const base = { id: "app", title: "Relier l'application au serveur" } as const;
  const known = address ? [] : ["Écrivez d'abord l'adresse du serveur à l'étape précédente."];
  switch (target) {
    case "react-native":
      return { ...base, todo: [...known, "Dans le dossier de l'application, créez un fichier .env avec la ligne ci-dessous.", "Relancez Expo : les écrans montrent les articles de la base, et les commandes partent."], copies: [{ label: "Copier la ligne", text: `EXPO_PUBLIC_API_URL=${at}` }] };
    case "flutter":
      return { ...base, todo: [...known, "Lancez l'application avec la commande ci-dessous. Donnez la même option à flutter build."], copies: [{ label: "Copier la commande", text: `flutter run --dart-define=API_URL=${at}` }] };
    case "swiftui":
      return { ...base, todo: [...known, "Dans Xcode, ouvrez App/Data/ServerAddress.swift et remplacez la ligne de l'adresse par celle-ci."], copies: [{ label: "Copier la ligne", text: `let serverAddress = "${at}"` }] };
    default:
      return { ...base, todo: [...known, "Dans l'application, ouvrez data/ServerAddress.kt et remplacez la ligne de l'adresse par celle-ci."], copies: [{ label: "Copier la ligne", text: `const val SERVER_ADDRESS = "${at}"` }] };
  }
}

/** La version web d'une application React Native, pour l'essayer sur un téléphone sans rien installer. */
const web = (address: string): LaunchStep => ({
  id: "web",
  title: "L'ouvrir sur votre téléphone, en version web",
  optional: true,
  todo: [
    ...(address ? [] : ["Écrivez d'abord l'adresse du serveur à l'étape « Vérifier le serveur »."]),
    "Dans Render, créez un site statique gratuit avec le dépôt de votre application.",
    "« Build Command » : copiez la commande ci-dessous. « Publish Directory » : dist.",
    "Ajoutez la variable EXPO_PUBLIC_API_URL, avec l'adresse du serveur.",
    "Quand le site est prêt, copiez son adresse. Dans les réglages du serveur, mettez-la dans ALLOWED_ORIGIN, sans barre à la fin.",
  ],
  links: [{ label: "Ouvrir Render", url: "https://dashboard.render.com" }],
  copies: [{ label: "Copier la commande", text: "npm install && npx expo export --platform web" }, ...(address ? [{ label: "Copier l'adresse du serveur", text: address }] : [])],
});

export function launchSteps({ services, target, files, address }: LaunchInput): LaunchStep[] {
  const of = (path: string) => files.find((f) => f.path === path)?.content ?? "";
  const bundled = services.database === "postgresql" && services.hosting === "docker";
  return [
    {
      id: "code",
      title: "Envoyer le code sur GitHub",
      todo: ["Créez un dépôt vide sur GitHub, si vous n'en avez pas encore. Il peut rester privé.", "Envoyez le code avec le formulaire ci-dessous.", "Ouvrez la pull request et acceptez-la avec « Merge » : sans cela, l'hébergeur ne voit pas le code."],
      links: [{ label: "Créer un dépôt GitHub", url: "https://github.com/new" }],
    },
    database(services),
    // Docker les crée lui-même avec la base.
    ...(bundled ? [] : [tables(services, `${of("server/db/schema.sql")}\n${of("server/db/seed.sql")}`)]),
    server(services),
    {
      id: "check",
      title: "Vérifier le serveur",
      todo: ["Copiez l'adresse du serveur chez votre hébergeur et collez-la ici.", "Ouvrez la page de contrôle : elle doit dire « ok ». Ouvrez ensuite les articles : ce sont ceux de votre design."],
      ...(address ? { links: [{ label: "Page de contrôle", url: `${address}/health` }, { label: "Les articles", url: `${address}/articles` }] } : {}),
    },
    app(target, address),
    ...(target === "react-native" ? [web(address)] : []),
    {
      id: "pay",
      title: "Paiement par carte et e-mails",
      optional: true,
      todo: ["Sans réglage, une commande est enregistrée « à encaisser » : vous êtes payé à la livraison.", "Pour les cartes, créez un compte Stripe et commencez en mode test. Les étapes sont dans server/README.md, partie 5.", "Pour les mots de passe oubliés, il faut un service d'e-mails : partie 6."],
      links: [{ label: "Ouvrir Stripe", url: "https://dashboard.stripe.com" }],
      warning: "Les clés de Stripe se collent seulement chez votre hébergeur.",
    },
  ];
}
