/** Modèles : réseau social, messagerie, musique. */
import { template, type Kit } from "./kit";
import { callPage, chatPage, formPage, settingsPage, sharePage } from "./pages";

export const social = template({
  id: "social",
  name: "Réseau social",
  description: "Fil, publication, commentaires, notifications et profil.",
  project: "Cercle",
  theme: { primary: "#B3256E", onPrimary: "#FFFFFF", tint: "#FCE6F0", background: "#FBF7F9", font: "Nunito", radius: 18, dark: { primary: "#FF9CCB", onPrimary: "#3D0823", tint: "#3A1B2B" } },
  tabs: [["Fil", "home", "home"], ["Publier", "plus", "new"], ["Alertes", "bell", "alerts"], ["Profil", "user", "profile"]],
  screens: [
    ["home", "Fil", (k) => {
      const post = (initials: string, name: string, when: string, photo: string, words: string, likes: string, comments: string) =>
        k.card("publication", [
          k.item(name, when, { initials, to: "person" }),
          k.image(photo, 200, { to: "post" }),
          k.body(words),
          k.row([k.icon("heart"), k.cap(likes), { ...k.icon("chat", { to: "post" }), role: "ouvrir les commentaires", style: { color: "color.text", padding: 10 } }, k.cap(comments), { ...k.icon("share", { to: "share", modal: true }), role: "partager" }], { role: "réactions", gap: 3 }),
        ], { style: { padding: "space.3" } });
      return { header: { title: "Cercle", actions: [["search", "search"]] }, tab: 0, body: [post("LB", "Lina Benali", "Il y a 12 min", "Photo d'un lac au lever du soleil", "Premier matin au lac. Aucun bruit.", "128", "14"), post("NR", "Noah Rossi", "Il y a 1 h", "Photo d'un pain maison", "Troisième essai, enfin réussi.", "46", "9")] };
    }],
    ["post", "Publication", (k) => ({
      header: { title: "Publication", back: true, actions: [["share", "share", "modal"]] },
      body: [
        k.item("Lina Benali", "Il y a 12 min", { initials: "LB", to: "person" }),
        k.image("Photo d'un lac au lever du soleil", 260),
        k.body("Premier matin au lac. Aucun bruit."),
        k.sub("Commentaires"),
        k.list("commentaires", [k.item("Noah Rossi", "Quelle lumière !", { initials: "NR", to: "person" }), k.item("Zoé Lambert", "C'est où exactement ?", { initials: "ZL", to: "person" })]),
      ],
      footer: [k.row([{ id: k.id("champ-commentaire"), type: "input", kind: "text", placeholder: "Ajouter un commentaire", style: { flex: 1, bg: "color.background", radius: "radius.full" } }, k.icon("send", { color: "primary" })], { role: "saisie du commentaire" })],
    })],
    ["new", "Publier", (k) => ({
      header: { title: "Nouvelle publication" },
      tab: 1,
      body: [k.image("Choisir une photo", 240), k.field("Légende", "Racontez ce moment"), k.sub("Qui peut voir ?"), k.chips("Amis", "Public", "Moi")],
      footer: [k.button("Publier", { to: "home" })],
    })],
    ["alerts", "Notifications", (k) => ({
      header: { title: "Notifications" },
      tab: 2,
      body: [k.sub("Aujourd'hui"), k.list("notifications du jour", [k.item("Noah aime votre photo", "Il y a 5 min", { icon: "heart", to: "post" }), k.item("Zoé vous suit", "Il y a 40 min", { icon: "user", to: "search" })]), k.sub("Cette semaine"), k.list("notifications de la semaine", [k.item("14 nouveaux commentaires", "Sur « Premier matin au lac »", { icon: "chat", to: "post" })])],
    })],
    ["profile", "Profil", (k) => {
      const photos = (a: string, b: string, c: string) => k.split([k.image(a, 110, { to: "post" }), k.image(b, 110, { to: "post" }), k.image(c, 110, { to: "post" })], "photos");
      return {
        header: { title: "Adam Morel", actions: [["settings", "settings"]] },
        tab: 3,
        body: [
          k.col([k.badge("AM", { initials: true, size: 80 }), k.sub("Adam Morel"), k.body("Photographe le week-end", "muted")], { role: "identité", gap: 2, align: "center" }),
          k.split([k.stat("Photos", "86"), k.stat("Abonnés", "1 204"), k.stat("Suivis", "312")], "chiffres du profil"),
          k.button("Modifier le profil", { kind: "secondary", to: "edit-profile", modal: true }),
          photos("Lac", "Forêt", "Marché"),
          photos("Phare", "Chat", "Vélo"),
        ],
      };
    }],
    ["search", "Recherche", (k) => ({
      header: { title: "Recherche", back: true },
      body: [k.search("Un nom"), k.list("personnes", [k.item("Lina Benali", "Photographe à Annecy", { initials: "LB", to: "person" }), k.item("Noah Rossi", "Boulanger amateur", { initials: "NR", to: "person" }), k.item("Zoé Lambert", "Aime la montagne", { initials: "ZL", to: "person" })])],
    })],
    ["person", "Personne", (k) => ({
      header: { title: "Lina Benali", back: true, actions: ["heart"] },
      body: [
        k.col([k.badge("LB", { initials: true, size: 80 }), k.sub("Lina Benali"), k.cap("Photographe à Annecy")], { role: "identité", gap: 2, align: "center" }),
        k.button("Écrire", { icon: "chat", to: "message" }),
        k.split([k.image("Colline", 110, { to: "post" }), k.image("Rivière", 110, { to: "post" }), k.image("Village", 110, { to: "post" })], "photos"),
      ],
    })],
    chatPage("message", "Message", "Nouveau message", "Bonjour ! Merci de me suivre."),
    sharePage(),
    formPage("edit-profile", "Modifier le profil", [["Nom", "Adam Morel"], ["Présentation", "Photographe le week-end"], ["Ville", "Lyon"]], "Enregistrer"),
    settingsPage("settings", "Réglages", [["Compte", ["Public", "Privé"]], ["Alertes", ["Toutes", "Amis", "Aucune"]]]),
  ],
});

export const messaging = template({
  id: "messaging",
  name: "Messagerie",
  description: "Conversations, discussion, appels et contacts.",
  project: "Allô",
  theme: { primary: "#1F6F43", onPrimary: "#FFFFFF", tint: "#DFF3E6", background: "#F6F8F5", font: "Inter", radius: 16, dark: { primary: "#86DBA8", onPrimary: "#062A16", tint: "#193224" } },
  tabs: [["Messages", "chat", "home"], ["Appels", "phone", "calls"], ["Contacts", "users", "contacts"]],
  screens: [
    ["home", "Messages", (k) => ({
      header: { title: "Messages", actions: [["plus", "contacts"]] },
      tab: 0,
      body: [k.search("Chercher une conversation"), k.list("conversations", [k.item("Zoé Lambert", "On se retrouve à 18 h ?", { initials: "ZL", to: "chat" }), k.item("Famille", "Papa : photo", { icon: "users", to: "chat" }), k.item("Paul Girard", "Merci, bien reçu", { initials: "PG", to: "chat" }), k.item("Club de course", "Départ dimanche à 9 h", { icon: "users", to: "chat" })])],
    })],
    ["chat", "Discussion", (k) => ({
      header: { title: "Zoé Lambert", back: true },
      body: [k.row([k.cap("Aujourd'hui")], { role: "date", justify: "center" }), k.bubble("Tu viens au concert ce soir ?"), k.bubble("Oui ! J'ai deux places.", true), k.bubble("Parfait. On se retrouve à 18 h devant l'entrée ?"), k.bubble("Ça marche, à tout à l'heure.", true)],
      footer: [k.row([k.icon("image", { color: "muted" }), { id: k.id("champ-message"), type: "input", kind: "text", placeholder: "Message", style: { flex: 1, bg: "color.background", radius: "radius.full" } }, k.icon("send", { color: "primary" })], { role: "saisie du message" })],
    })],
    ["calls", "Appels", (k) => ({
      header: { title: "Appels" },
      tab: 1,
      body: [k.chips("Tous", "Manqués"), k.list("appels", [k.item("Zoé Lambert", "Hier, 12 min", { initials: "ZL", to: "call", modal: true }), k.item("Paul Girard", "Lundi, manqué", { initials: "PG", to: "call", modal: true })])],
    })],
    ["contacts", "Contacts", (k) => ({
      header: { title: "Contacts", actions: [["plus", "new-contact", "modal"]] },
      tab: 2,
      body: [k.search("Chercher un contact"), k.list("contacts", [k.item("Inès Moreau", "En ligne", { initials: "IM", to: "contact" }), k.item("Paul Girard", "Vu à 10 h 30", { initials: "PG", to: "contact" }), k.item("Zoé Lambert", "En ligne", { initials: "ZL", to: "contact" })])],
    })],
    ["contact", "Fiche contact", (k) => ({
      header: { title: "Contact", back: true },
      body: [k.col([k.badge("ZL", { initials: true, size: 96 }), k.title("Zoé Lambert"), k.cap("En ligne", "success")], { role: "identité", gap: 2, align: "center" }), k.split([k.button("Écrire", { icon: "chat", to: "chat" }), k.button("Appeler", { kind: "secondary", icon: "phone", to: "call", modal: true })], "actions"), k.list("options du contact", [k.item("Médias partagés", "6 photos", { icon: "image", to: "media" }), k.item("Alertes", "Sons et messages", { icon: "bell", to: "alerts" })])],
    })],
    callPage("Zoé Lambert"),
    formPage("new-contact", "Nouveau contact", [["Nom", "Camille Martin"], ["Téléphone", "06 00 00 00 00"]], "Enregistrer le contact"),
    ["media", "Médias partagés", (k) => ({
      header: { title: "Médias partagés", back: true },
      body: [k.split([k.image("Concert", 150), k.image("Plage", 150)], "photos"), k.split([k.image("Gâteau", 150), k.image("Jardin", 150)], "photos"), k.split([k.image("Randonnée", 150), k.image("Marché", 150)], "photos")],
    })],
    settingsPage("alerts", "Alertes", [["Son", ["Normal", "Discret", "Coupé"]], ["Couper les alertes", ["Jamais", "1 heure", "Toujours"]]]),
  ],
});

const cover = (k: Kit, title: string, by: string) => k.card("pochette", [k.image(`Pochette : ${title}`, 120, { width: 120 }), k.body(title), k.cap(by)], { to: "player", gap: 1, style: { width: 146, padding: "space.3" } });

export const music = template({
  id: "music",
  name: "Musique et audio",
  description: "Découverte, lecteur, recherche et bibliothèque.",
  project: "Refrain",
  theme: { primary: "#8A3B12", onPrimary: "#FFFFFF", tint: "#F9E9DC", background: "#FAF6F1", font: "Space Grotesk", radius: 8, dark: { primary: "#F6B27F", onPrimary: "#331303", tint: "#38261A" } },
  tabs: [["Écouter", "home", "home"], ["Chercher", "search", "search"], ["À moi", "book", "library"]],
  screens: [
    ["home", "Écouter", (k) => ({
      header: { title: "Bonsoir", actions: [["settings", "settings"]] },
      tab: 0,
      body: [
        k.hero("à la une", [k.cap("Sélection du jour", "onPrimary"), k.title("Soirée calme", "onPrimary"), k.button("Écouter", { kind: "secondary", icon: "play", to: "player", modal: true })]),
        k.sub("Repris récemment"),
        k.carousel("écoutes récentes", [cover(k, "Marée basse", "Les Rivages"), cover(k, "Minuit dix", "Ana Sol"), cover(k, "Plein été", "Trio Verne")]),
        k.sub("Pour vous"),
        k.list("listes conseillées", [k.item("Concentration", "42 titres", { icon: "music", to: "playlist" }), k.item("Course à pied", "30 titres", { icon: "music", to: "playlist" })]),
      ],
    })],
    ["player", "Lecteur", (k) => ({
      header: { title: "Lecture en cours", back: true, actions: [["share", "share", "modal"]] },
      body: [
        k.image("Pochette : Marée basse", 330),
        k.row([k.col([k.title("Marée basse"), k.body("Les Rivages", "muted")]), k.icon("heart", { color: "primary" })], { role: "titre et favori", justify: "between" }),
        k.progress("lecture du titre", 40),
        k.row([k.cap("1:24"), k.cap("3:31")], { role: "temps", justify: "between" }),
        k.row([k.icon("bookmark", { size: 32 }), k.icon("pause", { size: 56, color: "primary" }), k.icon("skip-forward", { size: 36, to: "next-track" })], { role: "commandes de lecture", justify: "center", gap: 6 }),
      ],
    })],
    ["next-track", "Titre suivant", (k) => ({
      header: { title: "Titre suivant", back: true, actions: [["share", "share", "modal"]] },
      body: [
        k.image("Pochette : Grand large", 330),
        k.row([k.col([k.title("Grand large"), k.body("Les Rivages", "muted")]), k.icon("heart", { color: "primary" })], { role: "titre et favori", justify: "between" }),
        k.progress("lecture du titre", 2),
        k.row([k.cap("0:04"), k.cap("2:58")], { role: "temps", justify: "between" }),
        k.row([k.icon("skip-back", { size: 36, back: true }), k.icon("pause", { size: 56, color: "primary" }), k.icon("bookmark", { size: 32 })], { role: "commandes de lecture", justify: "center", gap: 6 }),
      ],
    })],
    ["playlist", "Liste", (k) => ({
      header: { title: "Concentration", back: true, actions: [["share", "share", "modal"]] },
      body: [k.image("Pochette de la liste", 180), k.title("Concentration"), k.cap("42 titres"), k.button("Tout écouter", { icon: "play", to: "player", modal: true }), k.list("titres", [k.item("Marée basse", "Les Rivages", { icon: "music", to: "player" }), k.item("Lignes claires", "Ana Sol", { icon: "music", to: "player" }), k.item("Bruit blanc", "Trio Verne", { icon: "music", to: "player" })])],
    })],
    ["search", "Chercher", (k) => {
      const genre = (name: string) => k.card("genre", [k.icon("music", { color: "primary" }), k.sub(name)], { to: "genre", style: { bg: "color.tint" } });
      return { header: { title: "Chercher" }, tab: 1, body: [k.search("Titre, artiste, émission"), k.sub("Genres"), k.split([genre("Jazz"), genre("Pop")], "genres"), k.split([genre("Classique"), genre("Rap")], "genres"), k.split([genre("Podcasts"), genre("Rock")], "genres")] };
    }],
    ["library", "Bibliothèque", (k) => ({
      header: { title: "Ma bibliothèque", actions: [["plus", "new-list", "modal"]] },
      tab: 2,
      body: [k.chips("Tout", "Listes", "Albums"), k.list("ma musique", [k.item("Titres aimés", "Liste, 128 titres", { icon: "heart", to: "playlist" }), k.item("Concentration", "Liste, 42 titres", { icon: "music", to: "playlist" }), k.item("Voyage", "Liste, 57 titres", { icon: "music", to: "playlist" }), k.item("Marée basse", "Album, 11 titres", { icon: "book", to: "playlist" })])],
    })],
    ["genre", "Genre", (k) => ({
      header: { title: "Jazz", back: true },
      body: [k.title("Jazz"), k.cap("Choisi pour vous"), k.list("titres du genre", [k.item("Minuit dix", "Ana Sol", { icon: "music", to: "player" }), k.item("Plein été", "Trio Verne", { icon: "music", to: "player" }), k.item("Lignes claires", "Ana Sol", { icon: "music", to: "player" })])],
    })],
    sharePage(),
    formPage("new-list", "Nouvelle liste", [["Nom de la liste", "Dimanche matin"], ["Description", "Facultatif"]], "Créer la liste"),
    settingsPage("settings", "Réglages", [["Qualité du son", ["Normale", "Haute", "Maximale"]], ["Écouter hors connexion", ["Oui", "Non"]]]),
  ],
});
