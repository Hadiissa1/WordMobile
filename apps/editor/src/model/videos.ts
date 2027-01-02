/**
 * Les vidéos d'explication, rangées par parties : l'accueil et la page
 * « Pas à pas » lisent cette liste. Ajouter une vidéo : son mp4 et son jpg dans
 * public/videos, ses étapes dans videoSteps.json, puis une ligne ici (docs/61).
 */
import written from "./videoSteps.json";

export interface Video {
  /** Nom du fichier dans public/videos, et clé dans videoSteps.json. */
  id: keyof typeof written;
  title: string;
  detail: string;
  /** Où le faire soi-même : le studio, ou l'espace client. */
  go: "studio" | "espace";
}

export interface Chapter {
  id: string;
  /** Le nom court, sur les boutons. */
  name: string;
  title: string;
  lead: string;
  videos: Video[];
}

export const TOUR: Video = { id: "visite", title: "Tout voir en une minute", detail: "De l'idée à l'application.", go: "studio" };

export const CHAPTERS: Chapter[] = [
  {
    id: "commencer",
    name: "Commencer",
    title: "Commencez en trois clics",
    lead: "Un langage, un modèle, et votre application est déjà là.",
    videos: [
      { id: "creer", title: "Créer son application", detail: "Le langage, le modèle, et c'est parti.", go: "studio" },
      { id: "connexion", title: "Se connecter", detail: "Avec Google, sans mot de passe à inventer.", go: "espace" },
    ],
  },
  {
    id: "dessiner",
    name: "Dessiner",
    title: "Dessinez-la à votre goût",
    lead: "Touchez ce que vous voulez changer. L'écran et le code suivent.",
    videos: [
      { id: "modifier", title: "Changer une page", detail: "Les textes et les couleurs, directement.", go: "studio" },
      { id: "ajouter", title: "Ajouter ce qui manque", detail: "Un graphique, un bouton, une page.", go: "studio" },
      { id: "photos", title: "Mettre ses propres photos", detail: "Importez-les, puis choisissez où va chacune.", go: "studio" },
      { id: "idees", title: "Animer et changer de style", detail: "Un clic dans « Idées », et c'est fait.", go: "studio" },
    ],
  },
  {
    id: "ia",
    name: "Demander à l'IA",
    title: "Demandez, l'IA dessine",
    lead: "Claude ou ChatGPT travaille dans votre projet, avec l'abonnement que vous avez déjà.",
    videos: [
      { id: "claude", title: "Travailler avec Claude", detail: "De l'exemple choisi à l'écran qui change.", go: "studio" },
      { id: "ia", title: "Demander à Claude ou ChatGPT", detail: "Montrez un endroit, dites ce que vous voulez.", go: "studio" },
      { id: "photos-ia", title: "Faire poser ses photos", detail: "L'IA les regarde et place la bonne.", go: "studio" },
    ],
  },
  {
    id: "essayer",
    name: "Essayer",
    title: "Essayez-la avant tout le monde",
    lead: "L'application marche avant même d'être publiée.",
    videos: [
      { id: "tester", title: "Essayer l'application", detail: "Comme sur un vrai téléphone.", go: "studio" },
      { id: "parcours", title: "Suivre un client", detail: "De l'accueil à la commande, page après page.", go: "studio" },
      { id: "verifier", title: "Vérifier chaque écran", detail: "Tous les téléphones, de jour comme de nuit.", go: "studio" },
    ],
  },
  {
    id: "publier",
    name: "Publier",
    title: "Emportez le code, et mettez-la en ligne",
    lead: "Le projet complet est à vous. WordMobile vous guide jusqu'au bout.",
    videos: [
      { id: "code", title: "Récupérer le code", detail: "Il s'écrit pendant que vous dessinez.", go: "studio" },
      { id: "github", title: "Envoyer le code sur GitHub", detail: "Reliez votre compte une fois, puis un clic.", go: "espace" },
      { id: "ligne", title: "Mettre en ligne", detail: "La base, le serveur, une étape à la fois.", go: "studio" },
    ],
  },
  {
    id: "espace",
    name: "S'organiser",
    title: "Retrouvez tout, et invitez qui vous voulez",
    lead: "Vos projets, vos connecteurs et votre équipe, au même endroit.",
    videos: [
      { id: "espace", title: "Découvrir son espace", detail: "Les projets, les connecteurs, le mode nuit.", go: "espace" },
      { id: "equipe", title: "Travailler à plusieurs", detail: "Un lien suffit pour partager un projet.", go: "espace" },
    ],
  },
];

/** Toutes les vidéos, dans l'ordre où on les regarde. */
export const VIDEOS: Video[] = [TOUR, ...CHAPTERS.flatMap((c) => c.videos)];

export const isVideo = (id: string | null): id is Video["id"] => VIDEOS.some((v) => v.id === id);

/** Ce que la vidéo montre, seconde par seconde. */
export const stepsOf = (id: Video["id"]) => written[id].steps as [number, string][];

/** La durée, comme « 0:21 ». */
export function timeOf(id: Video["id"]) {
  return clock(written[id].seconds);
}

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
