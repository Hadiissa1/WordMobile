/** Modèles : agent IA, SaaS, tâches, banque. */
import { template } from "./kit";

export const aiAgent = template({
  id: "ai-agent",
  name: "Agent IA",
  description: "Assistant qui discute, exécute des tâches et demande votre accord.",
  project: "Mon agent",
  theme: { primary: "#5B3FD6", onPrimary: "#FFFFFF", tint: "#ECE8FD", background: "#F8F7FC", font: "Inter", radius: 16, dark: { primary: "#B9A8FF", onPrimary: "#180B4A", tint: "#292245" } },
  tabs: [["Agent", "sparkle", "home"], ["Tâches", "check", "tasks"], ["Outils", "settings", "tools"]],
  screens: [
    ["home", "Accueil", (k) => ({
      header: { title: "Mon agent", actions: ["bell"] },
      tab: 0,
      body: [
        k.title("Que puis-je faire pour vous ?"),
        k.split([
          k.card("suggestion", [k.icon("mail", { color: "primary" }), k.body("Résumer mes e-mails")], { to: "chat" }),
          k.card("suggestion", [k.icon("calendar", { color: "primary" }), k.body("Préparer ma réunion")], { to: "chat" }),
        ], "suggestions"),
        k.split([
          k.card("suggestion", [k.icon("search", { color: "primary" }), k.body("Faire une recherche")], { to: "chat" }),
          k.card("suggestion", [k.icon("chart", { color: "primary" }), k.body("Analyser un tableau")], { to: "chat" }),
        ], "suggestions"),
        k.section("Récemment", "Tout voir", "tasks"),
        k.list("conversations récentes", [k.item("Compte rendu client", "Terminé à 9 h 40", { icon: "chat", to: "chat" }), k.item("Comparatif de fournisseurs", "Terminé hier", { icon: "chat", to: "chat" })]),
      ],
      footer: [k.button("Nouvelle demande", { icon: "plus", to: "chat" })],
    })],
    ["chat", "Conversation", (k) => ({
      header: { title: "Préparer ma réunion", back: true, actions: ["more"] },
      body: [
        k.bubble("Prépare ma réunion de 14 h avec l'équipe produit.", true),
        k.bubble("Je relis vos notes et l'agenda. J'ai trouvé 3 sujets ouverts depuis la dernière réunion."),
        k.card("étapes de l'agent", [k.cap("Étapes", "primary"), k.item("Agenda lu", "1 réunion trouvée", { icon: "check" }), k.item("Notes relues", "3 documents", { icon: "check" }), k.item("Envoi de l'ordre du jour", "Attend votre accord", { icon: "clock", to: "approval" })]),
        k.bubble("L'ordre du jour est prêt. Je l'envoie aux 5 participants ?"),
      ],
      footer: [k.row([{ id: k.id("champ-message"), type: "input", kind: "text", placeholder: "Écrire un message", style: { flex: 1, bg: "color.background", radius: "radius.full" } }, k.icon("send", { color: "primary" })], { role: "saisie du message" })],
    })],
    ["approval", "Accord demandé", (k) => ({
      header: { title: "Votre accord", back: true },
      body: [
        k.badge("lock", { size: 56 }),
        k.title("Envoyer cet e-mail ?"),
        k.body("L'agent n'envoie rien sans votre accord.", "muted"),
        k.card("e-mail proposé", [k.cap("À : équipe produit (5 personnes)"), k.sub("Ordre du jour, 14 h"), k.body("1. Retours clients de la semaine\n2. Date de sortie\n3. Budget du trimestre")]),
      ],
      footer: [k.button("Autoriser l'envoi", { to: "tasks" }), k.button("Refuser", { kind: "secondary", back: true })],
    })],
    ["tasks", "Tâches", (k) => ({
      header: { title: "Tâches", actions: ["filter"] },
      tab: 1,
      body: [
        k.chips("Toutes", "Actives", "Finies"),
        k.card("tâche en cours", [k.row([k.sub("Veille concurrentielle"), k.cap("En cours", "primary")], { role: "titre et état", justify: "between" }), k.progress("avancement", 60), k.cap("12 sources lues sur 20")], { to: "chat" }),
        k.list("tâches finies", [k.item("Ordre du jour envoyé", "Aujourd'hui, 11 h 05", { icon: "check" }), k.item("Factures classées", "Hier, 18 documents", { icon: "check" })]),
      ],
    })],
    ["tools", "Outils", (k) => ({
      header: { title: "Outils connectés" },
      tab: 2,
      body: [
        k.body("Choisissez ce que l'agent peut lire et faire.", "muted"),
        k.list("outils", [k.item("E-mail", "Lire, envoyer avec accord", { icon: "mail", right: "Actif", rightColor: "success" }), k.item("Agenda", "Lire et créer", { icon: "calendar", right: "Actif", rightColor: "success" }), k.item("Documents", "Lecture seule", { icon: "book", right: "Actif", rightColor: "success" }), k.item("Paiements", "Jamais sans accord", { icon: "card", right: "Coupé", rightColor: "muted" })]),
        k.button("Ajouter un outil", { kind: "secondary", icon: "plus" }),
      ],
    })],
  ],
});

export const saas = template({
  id: "saas",
  name: "SaaS",
  description: "Tableau de bord, clients, rapports et abonnement.",
  project: "Mon SaaS",
  theme: { primary: "#1D4ED8", onPrimary: "#FFFFFF", tint: "#E3EBFD", background: "#F6F8FB", font: "Inter", radius: 12, dark: { primary: "#9DBBFF", onPrimary: "#071B4D", tint: "#1D2A47" } },
  tabs: [["Tableau", "chart", "home"], ["Clients", "users", "customers"], ["Offre", "card", "plans"], ["Équipe", "settings", "team"]],
  screens: [
    ["home", "Tableau de bord", (k) => ({
      header: { title: "Tableau de bord", actions: ["bell"] },
      tab: 0,
      body: [
        k.split([k.stat("Revenu du mois", "12 480 €", "+8 % sur un mois"), k.stat("Clients actifs", "342", "+17 ce mois-ci")], "chiffres clés"),
        k.split([k.stat("Départs", "1,9 %", "-0,4 point"), k.stat("Essais", "56", "12 à relancer", "primary")], "chiffres clés"),
        k.card("revenu par mois", [k.sub("Revenu par mois"), k.bars("graphique en barres du revenu", [["Jan", 7], ["Fév", 8], ["Mar", 8.5], ["Avr", 10], ["Mai", 11.5], ["Juin", 12.5]])]),
        k.section("Activité", "Clients", "customers"),
        k.list("activité récente", [k.item("Atelier Nova", "Passe à l'offre Équipe", { icon: "arrow-up", right: "+49 €", rightColor: "success" }), k.item("Studio Lune", "Commence un essai", { icon: "user", to: "customer" })]),
      ],
    })],
    ["customers", "Clients", (k) => ({
      header: { title: "Clients", actions: ["plus"] },
      tab: 1,
      body: [
        k.search("Nom ou e-mail"),
        k.chips("Tous", "Payants", "Essais"),
        k.list("clients", [k.item("Atelier Nova", "Payant, 12 postes", { initials: "AN", to: "customer" }), k.item("Studio Lune", "Essai, 9 jours restants", { initials: "SL", to: "customer" }), k.item("Maison Verte", "Payant, 1 poste", { initials: "MV", to: "customer" }), k.item("Transport Rapide", "Payant, 34 postes", { initials: "TR", to: "customer" })]),
      ],
    })],
    ["customer", "Fiche client", (k) => ({
      header: { title: "Atelier Nova", back: true, actions: ["more"] },
      body: [
        k.row([k.badge("AN", { initials: true, size: 64 }), k.col([k.sub("Atelier Nova"), k.cap("Client depuis mars 2025")])], { role: "identité", gap: 3 }),
        k.split([k.stat("Par mois", "149 €"), k.stat("Postes", "12")], "chiffres du client"),
        k.sub("Factures"),
        k.list("factures", [k.item("Juin", "Payée le 2 juin", { icon: "check", right: "149 €" }), k.item("Mai", "Payée le 2 mai", { icon: "check", right: "149 €" })]),
        k.button("Écrire au client", { icon: "mail" }),
      ],
    })],
    ["plans", "Abonnement", (k) => {
      const plan = (name: string, price: string, detail: string, action: string, main = false) =>
        k.card(`offre ${name}`, [k.sub(name), k.title(price, main ? "primary" : "text"), k.body(detail, "muted"), k.button(action, { kind: main ? "primary" : "secondary" })], main ? { style: { borderWidth: 2, borderColor: "color.primary" } } : {});
      return { header: { title: "Votre offre" }, tab: 2, body: [k.body("Changez d'offre à tout moment, sans engagement.", "muted"), plan("Solo", "19 € / mois", "1 poste, 3 projets", "Choisir Solo"), plan("Équipe", "49 € / mois", "10 postes, projets illimités, rapports", "Choisir Équipe", true), plan("Entreprise", "Sur devis", "Connexion unique, assistance dédiée", "Nous contacter")] };
    }],
    ["team", "Équipe et réglages", (k) => ({
      header: { title: "Équipe" },
      tab: 3,
      body: [
        k.section("Membres"),
        k.list("membres", [k.item("Inès Moreau", "Propriétaire", { initials: "IM" }), k.item("Paul Girard", "Éditeur", { initials: "PG" }), k.item("Zoé Lambert", "Lecture seule", { initials: "ZL" })]),
        k.button("Inviter une personne", { icon: "plus" }),
        k.section("Réglages"),
        k.list("réglages", [k.item("Notifications", "E-mail et téléphone", { icon: "bell" }), k.item("Sécurité", "Double authentification active", { icon: "lock" })]),
      ],
    })],
  ],
});

export const tasks = template({
  id: "tasks",
  name: "Tâches et projets",
  description: "Journée, projets, détail d'une tâche et agenda.",
  project: "Au clair",
  theme: { primary: "#0B6B57", onPrimary: "#FFFFFF", tint: "#DDF3EC", background: "#F7F9F8", font: "Inter", radius: 12, dark: { primary: "#7ED8C0", onPrimary: "#04261E", tint: "#17332C" } },
  tabs: [["Aujourd'hui", "check", "home"], ["Projets", "book", "projects"], ["Agenda", "calendar", "agenda"]],
  screens: [
    ["home", "Aujourd'hui", (k) => ({
      header: { title: "Aujourd'hui", actions: ["search"] },
      tab: 0,
      body: [
        k.card("avancement du jour", [k.sub("3 tâches sur 5"), k.progress("tâches du jour", 60)]),
        k.sub("À faire"),
        k.list("tâches à faire", [k.item("Relire la proposition", "Projet Site web, 14 h", { icon: "clock", to: "task" }), k.item("Appeler le fournisseur", "Projet Boutique, 16 h", { icon: "phone", to: "task" })]),
        k.sub("Terminé"),
        k.list("tâches terminées", [k.item("Envoyer la facture", "9 h 20", { icon: "check" }), k.item("Préparer la démo", "10 h 45", { icon: "check" })]),
      ],
      footer: [k.button("Ajouter une tâche", { icon: "plus", to: "new", modal: true })],
    })],
    ["task", "Détail de la tâche", (k) => ({
      header: { title: "Tâche", back: true, actions: ["more"] },
      body: [
        k.title("Relire la proposition"),
        k.body("Vérifier les prix et la date de livraison avant l'envoi au client."),
        k.list("informations", [k.item("Échéance", "Aujourd'hui, 14 h", { icon: "calendar" }), k.item("Projet", "Site web", { icon: "book", to: "projects" }), k.item("Responsable", "Inès Moreau", { icon: "user" })]),
        k.sub("Sous-tâches"),
        k.list("sous-tâches", [k.item("Contrôler les totaux", "Fait", { icon: "check" }), k.item("Relire le calendrier", "À faire", { icon: "clock" })]),
      ],
      footer: [k.button("Marquer comme faite", { icon: "check", back: true })],
    })],
    ["new", "Nouvelle tâche", (k) => ({
      header: { title: "Nouvelle tâche", back: true },
      body: [k.field("Titre", "Que faut-il faire ?"), k.field("Détails", "Facultatif"), k.sub("Projet"), k.chips("Site", "Boutique", "Perso"), k.sub("Échéance"), k.chips("Aujourd'hui", "Demain", "Lundi")],
      footer: [k.button("Créer la tâche", { back: true })],
    })],
    ["projects", "Projets", (k) => {
      const project = (name: string, detail: string, pct: number) => k.card("carte projet", [k.row([k.sub(name), k.cap(`${pct} %`, "primary")], { role: "nom et avancement", justify: "between" }), k.progress(`avancement de ${name}`, pct), k.cap(detail)], { to: "home" });
      return { header: { title: "Projets", actions: ["plus"] }, tab: 1, body: [project("Site web", "8 tâches, 3 personnes", 70), project("Boutique", "14 tâches, 2 personnes", 35), project("Déménagement", "5 tâches", 20)] };
    }],
    ["agenda", "Agenda", (k) => ({
      header: { title: "Agenda" },
      tab: 2,
      body: [k.chips("Jour", "Semaine", "Mois"), k.sub("Mardi 10 juin"), k.list("rendez-vous", [k.item("Point d'équipe", "9 h à 9 h 30", { icon: "users" }), k.item("Relire la proposition", "14 h", { icon: "clock", to: "task" }), k.item("Appel fournisseur", "16 h", { icon: "phone", to: "task" })])],
    })],
  ],
});

export const banking = template({
  id: "banking",
  name: "Banque et finance",
  description: "Comptes, virement, carte et budget du mois.",
  project: "Ma banque",
  theme: { primary: "#123B6D", onPrimary: "#FFFFFF", tint: "#E2EBF6", background: "#F5F7FA", font: "Inter", radius: 14, dark: { primary: "#9CC3F2", onPrimary: "#06203F", tint: "#1B2C42" } },
  tabs: [["Comptes", "home", "home"], ["Budget", "chart", "budget"], ["Carte", "card", "card"]],
  screens: [
    ["home", "Comptes", (k) => ({
      header: { title: "Bonjour Inès", actions: ["bell"] },
      tab: 0,
      body: [
        k.hero("solde du compte", [k.cap("Compte courant", "onPrimary"), k.title("2 846,20 €", "onPrimary"), k.cap("Mis à jour à 9 h 12", "onPrimary")]),
        k.split([k.button("Virement", { icon: "send", to: "transfer" }), k.button("Budget", { kind: "secondary", icon: "chart", to: "budget" })], "actions rapides"),
        k.sub("Opérations"),
        k.list("opérations", [k.item("Supermarché", "Aujourd'hui", { icon: "cart", right: "-42,10 €" }), k.item("Salaire", "Hier", { icon: "arrow-up", right: "+2 150,00 €", rightColor: "success" }), k.item("Électricité", "2 juin", { icon: "home", right: "-68,00 €" }), k.item("Restaurant", "1er juin", { icon: "food", right: "-27,50 €" })]),
      ],
    })],
    ["transfer", "Virement", (k) => ({
      header: { title: "Virement", back: true },
      body: [k.sub("Vers"), k.list("bénéficiaires", [k.item("Paul Girard", "Se termine par 0187", { initials: "PG", right: "Choisi", rightColor: "primary" }), k.item("Zoé Lambert", "Se termine par 5520", { initials: "ZL" })]), k.field("Montant", "50,00 €", "number"), k.field("Motif", "Courses du week-end")],
      footer: [k.button("Vérifier le virement", { to: "confirm", modal: true })],
    })],
    ["confirm", "Vérification", (k) => ({
      header: { title: "Vérification", back: true },
      body: [k.title("50,00 € à Paul Girard"), k.list("détail du virement", [k.item("Depuis", "Compte courant", { icon: "home" }), k.item("Date", "Aujourd'hui, immédiat", { icon: "calendar" }), k.item("Motif", "Courses du week-end", { icon: "book" })]), k.body("Vérifiez bien le bénéficiaire : un virement immédiat ne s'annule pas.", "muted")],
      footer: [k.button("Valider avec mon code", { icon: "lock", to: "home" }), k.button("Modifier", { kind: "secondary", back: true })],
    })],
    ["budget", "Budget", (k) => ({
      header: { title: "Budget de juin" },
      tab: 1,
      body: [
        k.card("dépenses du mois", [k.cap("Dépensé sur 1 500 €"), k.title("930 €"), k.progress("budget dépensé", 62)]),
        k.card("dépenses par semaine", [k.sub("Par semaine"), k.bars("graphique en barres des dépenses", [["S1", 280], ["S2", 210], ["S3", 320], ["S4", 120]])]),
        k.list("dépenses par catégorie", [k.item("Courses", "Sur 400 €", { icon: "cart", right: "310 €" }), k.item("Maison", "Sur 600 €", { icon: "home", right: "420 €" }), k.item("Sorties", "Sur 250 €", { icon: "food", right: "200 €" })]),
      ],
    })],
    ["card", "Carte", (k) => ({
      header: { title: "Ma carte" },
      tab: 2,
      body: [k.hero("carte bancaire", [k.cap("Carte principale", "onPrimary"), k.title("•••• 4242", "onPrimary"), k.cap("Expire en 09/28", "onPrimary")], { gap: 3 }), k.list("réglages de la carte", [k.item("Bloquer la carte", "Elle fonctionne", { icon: "lock" }), k.item("Paiement sans contact", "Actif", { icon: "check" }), k.item("Plafond", "1 200 € sur 30 jours", { icon: "chart" })]), k.button("Voir mes opérations", { kind: "secondary", to: "home" })],
    })],
  ],
});
