/** Modèles : sport, apprentissage, santé. */
import { template } from "./kit";

export const fitness = template({
  id: "fitness",
  name: "Sport et bien-être",
  description: "Objectif du jour, séances, exercice en cours et progrès.",
  project: "Élan",
  theme: { primary: "#C03A0A", onPrimary: "#FFFFFF", tint: "#FFE9DF", background: "#F8F7F5", font: "Inter", radius: 20, dark: { primary: "#FFA27A", onPrimary: "#361003", tint: "#3B2117" } },
  tabs: [["Jour", "home", "home"], ["Séances", "play", "workouts"], ["Progrès", "chart", "progress"]],
  screens: [
    ["home", "Aujourd'hui", (k) => ({
      header: { title: "Aujourd'hui", actions: ["bell"] },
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
      return { header: { title: "Séances", actions: ["filter"] }, tab: 1, body: [k.chips("Toutes", "Force", "Cardio", "Yoga"), w("Haut du corps", "25 min, intermédiaire"), w("Cardio express", "12 min, tous niveaux"), w("Étirements du soir", "15 min, doux")] };
    }],
    ["session", "Exercice en cours", (k) => ({
      header: { title: "Haut du corps", back: true },
      body: [
        k.cap("Exercice 3 sur 8", "primary"),
        k.progress("avancement de la séance", 38),
        k.image("Démonstration des pompes", 260),
        k.col([k.title("Pompes"), k.body("12 répétitions, dos bien droit", "muted")], { role: "exercice", align: "center" }),
        k.row([k.icon("skip-back", { size: 32 }), k.icon("pause", { size: 56, color: "primary" }), k.icon("skip-forward", { size: 32 })], { role: "commandes", justify: "center", gap: 6 }),
      ],
      footer: [k.button("Terminer la séance", { to: "progress" })],
    })],
    ["progress", "Progrès", (k) => ({
      header: { title: "Progrès" },
      tab: 2,
      body: [
        k.chips("Semaine", "Mois", "Année"),
        k.card("minutes actives", [k.sub("Minutes actives"), k.bars("graphique en barres des minutes actives", [["L", 25], ["M", 40], ["M", 15], ["J", 50], ["V", 30], ["S", 65], ["D", 20]])]),
        k.split([k.stat("Séances", "4", "+1 cette semaine"), k.stat("Série", "9 jours", "Record : 14", "primary")], "chiffres"),
        k.list("dernières séances", [k.item("Cardio express", "Hier, 12 min", { icon: "check" }), k.item("Yoga du matin", "Dimanche, 20 min", { icon: "check" })]),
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
      const c = (name: string, detail: string) => k.card("carte cours", [k.image(`Illustration : ${name}`, 100), k.body(name), k.cap(detail)], { to: "course", gap: 1, style: { padding: "space.3" } });
      return {
        header: { title: "Bonjour Adam", actions: ["bell"] },
        tab: 0,
        body: [k.card("reprendre", [k.cap("Reprendre", "primary"), k.sub("Espagnol débutant"), k.progress("cours d'espagnol", 45), k.button("Continuer la leçon 6", { to: "lesson" })]), k.section("À découvrir"), k.chips("Langues", "Maths", "Code", "Arts"), k.split([c("Python en douceur", "18 leçons"), c("Dessin au trait", "9 leçons")], "cours"), k.split([c("Statistiques", "14 leçons"), c("Anglais oral", "22 leçons")], "cours")],
      };
    }],
    ["course", "Cours", (k) => ({
      header: { title: "Espagnol débutant", actions: ["heart"] },
      tab: 1,
      body: [k.image("Illustration du cours d'espagnol", 160), k.body("Les bases pour voyager : se présenter, commander, demander son chemin."), k.progress("avancement du cours", 45), k.list("leçons", [k.item("5. Au café", "Terminée", { icon: "check", to: "lesson" }), k.item("6. Demander son chemin", "8 min", { icon: "play", to: "lesson" }), k.item("7. À l'hôtel", "10 min", { icon: "lock" })])],
    })],
    ["lesson", "Leçon", (k) => ({
      header: { title: "Leçon 6", back: true },
      body: [k.image("Vidéo de la leçon", 200), k.title("Demander son chemin"), k.body("« ¿Dónde está la estación? » veut dire « Où est la gare ? »."), k.card("à retenir", [k.cap("À retenir", "primary"), k.body("a la derecha : à droite\na la izquierda : à gauche\ntodo recto : tout droit")], { style: { bg: "color.tint" } })],
      footer: [k.button("Passer au quiz", { to: "quiz" })],
    })],
    ["quiz", "Quiz", (k) => {
      const answer = (s: string) => k.button(s, { kind: "secondary" });
      return { header: { title: "Quiz", back: true }, body: [k.cap("Question 2 sur 5"), k.progress("avancement du quiz", 40), k.title("Que veut dire « a la derecha » ?"), k.col([answer("À droite"), answer("À gauche"), answer("Tout droit")], { role: "réponses", gap: 3 })], footer: [k.button("Valider ma réponse", { to: "profile" })] };
    }],
    ["profile", "Ma progression", (k) => ({
      header: { title: "Ma progression" },
      tab: 2,
      body: [k.split([k.stat("Série", "12 jours"), k.stat("Leçons", "37")], "chiffres"), k.card("temps d'étude", [k.sub("Minutes par jour"), k.bars("graphique en barres du temps d'étude", [["L", 12], ["M", 20], ["M", 8], ["J", 25], ["V", 15], ["S", 30], ["D", 10]])]), k.sub("Récompenses"), k.list("récompenses", [k.item("Première semaine", "7 jours de suite", { icon: "star" }), k.item("Sans faute", "Un quiz parfait", { icon: "star" })])],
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
      header: { title: "Bien suivi", actions: ["bell"] },
      tab: 0,
      body: [
        k.search("Spécialité, nom, ville"),
        k.card("prochain rendez-vous", [k.cap("Prochain rendez-vous", "primary"), k.sub("Dr Moreau, médecin généraliste"), k.body("Jeudi 12 juin à 9 h 15")], { to: "appointments", style: { bg: "color.tint" } }),
        k.sub("Spécialités"),
        k.chips("Généraliste", "Dentiste", "Pédiatre"),
        k.sub("Près de chez vous"),
        k.list("soignants", [k.item("Dr Inès Moreau", "Généraliste, à 400 m", { initials: "IM", to: "doctor" }), k.item("Dr Paul Girard", "Dentiste, à 1,2 km", { initials: "PG", to: "doctor" })]),
      ],
    })],
    ["doctor", "Fiche du soignant", (k) => ({
      header: { title: "Dr Inès Moreau", back: true, actions: ["heart"] },
      body: [
        k.row([k.badge("IM", { initials: true, size: 72 }), k.col([k.sub("Dr Inès Moreau"), k.cap("Médecin généraliste"), k.cap("Accepte de nouveaux patients", "success")])], { role: "identité", gap: 3 }),
        k.list("informations", [k.item("12 rue des Lilas, Lyon", "Accès en fauteuil roulant", { icon: "pin" }), k.item("Consultation", "Durée : 20 minutes", { icon: "clock" })]),
        k.sub("Jeudi 12 juin"),
        k.split([k.button("9 h 15"), k.button("10 h 00", { kind: "secondary" }), k.button("11 h 40", { kind: "secondary" })], "créneaux"),
      ],
      footer: [k.button("Prendre rendez-vous", { icon: "calendar", to: "confirm", modal: true })],
    })],
    ["confirm", "Confirmation", (k) => ({
      header: { title: "Confirmation", back: true },
      body: [k.badge("calendar", { size: 64 }), k.title("Jeudi 12 juin à 9 h 15"), k.body("Dr Inès Moreau, 12 rue des Lilas, Lyon", "muted"), k.field("Motif", "Visite de contrôle"), k.cap("Un rappel vous sera envoyé la veille.")],
      footer: [k.button("Confirmer", { to: "appointments" })],
    })],
    ["appointments", "Rendez-vous", (k) => ({
      header: { title: "Rendez-vous", actions: ["plus"] },
      tab: 1,
      body: [k.sub("À venir"), k.card("rendez-vous à venir", [k.sub("Jeudi 12 juin à 9 h 15"), k.body("Dr Inès Moreau"), k.split([k.button("Déplacer", { kind: "secondary", to: "doctor" }), k.button("Itinéraire", { kind: "secondary", icon: "pin" })], "actions")]), k.sub("Passés"), k.list("rendez-vous passés", [k.item("Dr Paul Girard", "Dentiste, 4 mars", { icon: "check" })])],
    })],
    ["records", "Dossier", (k) => ({
      header: { title: "Mon dossier" },
      tab: 2,
      body: [k.list("documents", [k.item("Ordonnance", "Dr Moreau, 2 mai", { icon: "book" }), k.item("Résultats d'analyse", "Laboratoire, 28 avril", { icon: "chart" }), k.item("Vaccins", "À jour", { icon: "check" })]), k.button("Ajouter un document", { kind: "secondary", icon: "plus" }), k.cap("Vos documents ne sont partagés qu'avec votre accord.")],
    })],
  ],
});
