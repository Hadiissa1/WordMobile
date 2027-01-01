/** Modèles : sport, apprentissage, santé. */
import { template } from "./kit";
import { donePage, formPage, noticesPage } from "./pages";

export const fitness = template({
  id: "fitness",
  name: "Sport et bien-être",
  description: "Objectif du jour, séances, exercice en cours et progrès.",
  project: "Élan",
  theme: { primary: "#C03A0A", onPrimary: "#FFFFFF", tint: "#FFE9DF", background: "#F8F7F5", font: "Inter", radius: 20, dark: { primary: "#FFA27A", onPrimary: "#361003", tint: "#3B2117" } },
  tabs: [["Jour", "home", "home"], ["Séances", "play", "workouts"], ["Progrès", "chart", "progress"]],
  screens: [
    ["home", "Aujourd'hui", (k) => ({
      header: { title: "Aujourd'hui", actions: [["bell", "notifications"]] },
      tab: 0,
      body: [
        k.card("objectif du jour", [k.cap("Objectif du jour"), k.title("6 420 pas"), k.progress("pas du jour", 64), k.cap("Encore 3 580 pas")]),
        k.split([k.stat("Énergie", "410 kcal"), k.stat("Sommeil", "7 h 20")], "chiffres du jour"),
        k.section("Séance du jour", "Toutes", "workouts"),
        k.hero("séance du jour", [k.title("Haut du corps", "onPrimary"), k.body("25 min, sans matériel", "onPrimary"), k.button("Commencer", { kind: "secondary", icon: "play", to: "session", modal: true })]),
      ],
    })],
    ["workouts", "Séances", (k) => {
      const w = (name: string, detail: string) => k.card("carte séance", [k.image(`Photo : ${name}`, 130), k.sub(name), k.cap(detail)], { to: "session", gap: 1, style: { padding: "space.3" } });
      return { header: { title: "Séances" }, tab: 1, body: [k.chips("Toutes", "Force", "Cardio", "Yoga"), w("Haut du corps", "Force, 25 min"), w("Cardio express", "Cardio, 12 min"), w("Étirements du soir", "Yoga, 15 min")] };
    }],
    ["session", "Exercice en cours", (k) => ({
      header: { title: "Haut du corps", back: true },
      body: [
        k.cap("Exercice 1 sur 2", "primary"),
        k.progress("avancement de la séance", 50),
        k.image("Démonstration du rowing", 260),
        k.col([k.title("Rowing haltères"), k.body("12 répétitions, dos bien droit", "muted")], { role: "exercice", align: "center" }),
        k.row([k.icon("pause", { size: 56, color: "primary" }), k.icon("skip-forward", { size: 32, to: "next-exercise" })], { role: "commandes", justify: "center", gap: 6 }),
      ],
      footer: [k.button("Exercice suivant", { to: "next-exercise" })],
    })],
    ["next-exercise", "Dernier exercice", (k) => ({
      header: { title: "Dernier exercice", back: true },
      body: [
        k.cap("Exercice 2 sur 2", "primary"),
        k.progress("avancement de la séance", 99),
        k.image("Démonstration du soulevé de terre", 260),
        k.col([k.title("Soulevé de terre"), k.body("15 répétitions, talons au sol", "muted")], { role: "exercice", align: "center" }),
        k.row([k.icon("skip-back", { size: 32, back: true }), k.icon("pause", { size: 56, color: "primary" })], { role: "commandes", justify: "center", gap: 6 }),
      ],
      footer: [k.button("Terminer la séance", { to: "finished" })],
    })],
    donePage("finished", "Séance terminée", "Bravo !", "Votre séance est terminée. Pensez à boire et à vous étirer.", ["Voir mes progrès", "progress"]),
    noticesPage(["C'est l'heure de bouger", "Il y a 10 min", "play", "workouts"], ["Une série de 9 jours", "Ce matin", "star", "progress"]),
    ["progress", "Progrès", (k) => ({
      header: { title: "Progrès" },
      tab: 2,
      body: [
        k.card("minutes actives", [k.sub("Minutes actives cette semaine"), k.bars("graphique en barres des minutes actives", [["L", 25], ["M", 40], ["M", 15], ["J", 50], ["V", 30], ["S", 65], ["D", 20]])]),
        k.split([k.stat("Séances", "4", "+1 cette semaine"), k.stat("Série", "9 jours", "Record : 14", "primary")], "chiffres"),
        k.list("dernières séances", [k.item("Cardio express", "Hier, 12 min", { icon: "check", to: "session" }), k.item("Étirements du soir", "Dimanche, 15 min", { icon: "check", to: "session" })]),
      ],
    })],
  ],
});

export const learning = template({
  id: "learning",
  name: "Éducation",
  description: "Cours, leçon, quiz et progression de l'élève.",
  project: "Tableau noir",
  theme: { primary: "#6A2FA0", onPrimary: "#FFFFFF", tint: "#F1E7FA", background: "#FAF8FC", font: "Nunito", radius: 16, dark: { primary: "#D3A9F7", onPrimary: "#2A0A45", tint: "#30213F" } },
  tabs: [["Accueil", "home", "home"], ["Cours", "book", "course"], ["Moi", "user", "profile"]],
  screens: [
    ["home", "Accueil", (k) => {
      const c = (name: string, detail: string) => k.item(name, detail, { icon: "book", to: "discover" });
      return {
        header: { title: "Bonjour Adam", actions: [["bell", "notifications"]] },
        tab: 0,
        body: [k.card("reprendre", [k.cap("Reprendre", "primary"), k.sub("Espagnol débutant"), k.progress("cours d'espagnol", 45), k.button("Continuer la leçon 6", { to: "lesson" })]), k.section("À découvrir"), k.chips("Tout", "Langues", "Maths", "Code", "Arts"), k.list("cours", [c("Python en douceur", "Code, 18 leçons"), c("Dessin au trait", "Arts, 9 leçons"), c("Statistiques", "Maths, 14 leçons"), c("Anglais oral", "Langues, 22 leçons")])],
      };
    }],
    ["course", "Cours", (k) => ({
      header: { title: "Espagnol débutant" },
      tab: 1,
      body: [k.image("Illustration du cours d'espagnol", 160), k.body("Les bases pour voyager : se présenter, commander, demander son chemin."), k.progress("avancement du cours", 45), k.list("leçons", [k.item("5. Au café", "Terminée", { icon: "check", to: "lesson" }), k.item("6. Demander son chemin", "8 min", { icon: "play", to: "lesson" }), k.item("7. À l'hôtel", "Après la leçon 6", { icon: "lock", info: true })])],
    })],
    ["lesson", "Leçon", (k) => ({
      header: { title: "Leçon 6", back: true },
      body: [k.image("Vidéo de la leçon", 200), k.title("Demander son chemin"), k.body("« ¿Dónde está la estación? » veut dire « Où est la gare ? »."), k.card("à retenir", [k.cap("À retenir", "primary"), k.body("a la derecha : à droite\na la izquierda : à gauche\ntodo recto : tout droit")], { style: { bg: "color.tint" } })],
      footer: [k.button("Passer au quiz", { to: "quiz" })],
    })],
    ["quiz", "Quiz", (k) => {
      const answer = (s: string) => k.button(s, { kind: "secondary" });
      return { header: { title: "Quiz", back: true }, body: [k.cap("Question 2 sur 5"), k.progress("avancement du quiz", 40), k.title("Que veut dire « a la derecha » ?"), k.col([answer("À droite"), answer("À gauche"), answer("Tout droit")], { role: "choix de la réponse", gap: 3 })], footer: [k.button("Valider ma réponse", { to: "answer" })] };
    }],
    ["answer", "Réponse", (k) => ({
      header: { title: "Réponse", back: true },
      body: [k.badge("check", { size: 64 }), k.title("C'était « à droite »"), k.body("a la derecha : à droite\na la izquierda : à gauche\ntodo recto : tout droit")],
      footer: [k.button("Voir ma progression", { to: "profile" }), k.button("Refaire la question", { kind: "secondary", back: true })],
    })],
    ["discover", "Découvrir un cours", (k) => ({
      header: { title: "Python en douceur", back: true, actions: ["heart"] },
      body: [k.image("Illustration du cours", 180), k.title("Python en douceur"), k.cap("Code, 18 leçons"), k.body("Des leçons courtes, un quiz à la fin de chacune, et votre progression gardée d'un jour à l'autre.")],
      footer: [k.button("M'inscrire à ce cours", { to: "enrolled" })],
    })],
    donePage("enrolled", "Inscription", "C'est parti !", "Votre inscription à Python en douceur est enregistrée. La première leçon arrive.", ["Retour à l'accueil", "home"]),
    noticesPage(["Votre leçon vous attend", "Il y a 1 h", "play", "lesson"], ["12 jours de suite", "Ce matin", "star", "profile"]),
    ["profile", "Ma progression", (k) => ({
      header: { title: "Ma progression" },
      tab: 2,
      body: [k.split([k.stat("Série", "12 jours"), k.stat("Leçons", "37")], "chiffres"), k.card("temps d'étude", [k.sub("Minutes par jour"), k.bars("graphique en barres du temps d'étude", [["L", 12], ["M", 20], ["M", 8], ["J", 25], ["V", 15], ["S", 30], ["D", 10]])]), k.sub("Récompenses"), k.list("récompenses", [k.item("Première semaine", "7 jours de suite", { icon: "star", info: true }), k.item("Sans faute", "Un quiz parfait", { icon: "star", info: true })])],
    })],
  ],
});

export const health = template({
  id: "health",
  name: "Santé et rendez-vous",
  description: "Recherche de soignant, prise de rendez-vous et ordonnances.",
  project: "Bien suivi",
  theme: { primary: "#0A6A9A", onPrimary: "#FFFFFF", tint: "#E0F0F8", background: "#F6F9FB", font: "Inter", radius: 14, dark: { primary: "#83CBF0", onPrimary: "#04283B", tint: "#172F3C" } },
  tabs: [["Accueil", "home", "home"], ["Rendez-vous", "calendar", "appointments"], ["Dossier", "book", "records"]],
  screens: [
    ["home", "Accueil", (k) => ({
      header: { title: "Bien suivi", actions: [["bell", "notifications"]] },
      tab: 0,
      body: [
        k.search("Spécialité, nom, ville"),
        k.card("prochain rendez-vous", [k.cap("Prochain rendez-vous", "primary"), k.sub("Dr Inès Moreau"), k.body("Jeudi 12 juin à 9 h 15")], { to: "appointments", style: { bg: "color.tint" } }),
        k.sub("Spécialités"),
        k.chips("Tous", "Généraliste", "Dentiste"),
        k.sub("Près de chez vous"),
        k.list("soignants", [k.item("Dr Inès Moreau", "Généraliste, à 400 m", { initials: "IM", to: "doctor" }), k.item("Dr Paul Girard", "Dentiste, à 1,2 km", { initials: "PG", to: "doctor" })]),
      ],
    })],
    ["doctor", "Fiche du soignant", (k) => ({
      header: { title: "Dr Inès Moreau", back: true, actions: ["heart"] },
      body: [
        k.row([k.badge("IM", { initials: true, size: 72 }), k.col([k.sub("Dr Inès Moreau"), k.cap("Généraliste, à 400 m"), k.cap("Accepte de nouveaux patients", "success")])], { role: "identité", gap: 3 }),
        k.list("informations", [k.item("12 rue des Lilas, Lyon", "Accès en fauteuil roulant", { icon: "pin", info: true }), k.item("Consultation", "Durée : 20 minutes", { icon: "clock", info: true })]),
        k.sub("Jeudi 12 juin"),
        k.split([k.button("9 h 15"), k.button("10 h 00", { kind: "secondary" }), k.button("11 h 40", { kind: "secondary" })], "créneaux"),
      ],
      footer: [k.button("Prendre rendez-vous", { icon: "calendar", to: "confirm", modal: true })],
    })],
    ["confirm", "Confirmation", (k) => ({
      header: { title: "Confirmation", back: true },
      body: [k.badge("calendar", { size: 64 }), k.title("Dernière étape"), k.body("Dites au soignant pourquoi vous venez.", "muted"), k.card("rendez-vous demandé", [k.sub("Dr Inès Moreau"), k.body("Jeudi 12 juin à 9 h 15")]), k.field("Motif", "Visite de contrôle"), k.cap("Un rappel vous sera envoyé la veille.")],
      footer: [k.button("Confirmer", { to: "booked" })],
    })],
    donePage("booked", "Rendez-vous pris", "C'est noté !", "Votre demande est envoyée au cabinet.", ["Voir mes rendez-vous", "appointments"]),
    noticesPage(["Rendez-vous jeudi", "Rappel, il y a 1 h", "calendar", "appointments"], ["Nouvelle ordonnance", "Hier", "book", "records"]),
    ["appointments", "Rendez-vous", (k) => ({
      header: { title: "Rendez-vous", actions: [["plus", "home"]] },
      tab: 1,
      body: [k.sub("À venir"), k.card("rendez-vous à venir", [k.sub("Jeudi 12 juin à 9 h 15"), k.body("Dr Inès Moreau"), k.cap("Visite de contrôle"), k.split([k.button("Déplacer", { kind: "secondary", to: "doctor" }), k.button("Itinéraire", { kind: "secondary", to: "route" })], "actions")]), k.sub("Passés"), k.list("rendez-vous passés", [k.item("Dr Paul Girard", "Dentiste, 4 mars", { icon: "check", info: true })])],
    })],
    ["route", "Itinéraire", (k) => ({
      header: { title: "Itinéraire", back: true },
      body: [k.image("Plan jusqu'au cabinet", 260), k.title("12 rue des Lilas"), k.list("trajets", [k.item("À pied", "6 minutes", { icon: "pin", right: "Choisi", rightColor: "primary" }), k.item("En bus", "3 minutes, ligne 9", { icon: "truck" })])],
    })],
    ["records", "Dossier", (k) => ({
      header: { title: "Mon dossier" },
      tab: 2,
      body: [k.list("documents", [k.item("Ordonnance", "Dr Moreau, 2 mai", { icon: "book", to: "document" }), k.item("Résultats d'analyse", "Laboratoire, 28 avril", { icon: "chart", to: "document" }), k.item("Vaccins", "À jour", { icon: "check", to: "document" })]), k.button("Ajouter un document", { kind: "secondary", icon: "plus", to: "new-document", modal: true }), k.cap("Vos documents ne sont partagés qu'avec votre accord.")],
    })],
    ["document", "Document", (k) => ({
      header: { title: "Ordonnance", back: true },
      body: [k.image("Aperçu du document", 320), k.title("Ordonnance"), k.cap("Dr Moreau, 2 mai"), k.choice("Qui peut le voir ?", ["Moi seul", "Mon médecin"])],
    })],
    formPage("new-document", "Nouveau document", [["Nom du document", "Ordonnance"], ["Date", "12 juin"]], "Enregistrer le document"),
  ],
});
