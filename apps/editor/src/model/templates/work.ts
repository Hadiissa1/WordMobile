/** Modèles : agent IA, SaaS, tâches, banque. */
import { template } from "./kit";
import { chatPage, donePage, formPage, noticesPage, settingsPage } from "./pages";

export const aiAgent = template({
  id: "ai-agent",
  name: "Agent IA",
  description: "Assistant qui discute, exécute des tâches et demande votre accord.",
  project: "Mon agent",
  theme: { primary: "#5B3FD6", onPrimary: "#FFFFFF", tint: "#ECE8FD", background: "#F8F7FC", font: "Inter", radius: 16, dark: { primary: "#B9A8FF", onPrimary: "#180B4A", tint: "#292245" } },
  tabs: [["Agent", "sparkle", "home"], ["Tâches", "check", "tasks"], ["Outils", "settings", "tools"]],
  screens: [
    ["home", "Accueil", (k) => ({
      header: { title: "Mon agent", actions: [["bell", "notifications"]] },
      tab: 0,
      body: [
        k.title("Que puis-je faire pour vous ?"),
        k.split([
          k.card("suggestion", [k.icon("mail", { color: "primary" }), k.body("Résumer mes e-mails")], { to: "ask" }),
          k.card("suggestion", [k.icon("calendar", { color: "primary" }), k.body("Trier mes factures")], { to: "ask" }),
        ], "suggestions"),
        k.split([
          k.card("suggestion", [k.icon("search", { color: "primary" }), k.body("Faire une recherche")], { to: "ask" }),
          k.card("suggestion", [k.icon("chart", { color: "primary" }), k.body("Analyser un tableau")], { to: "ask" }),
        ], "suggestions"),
        k.section("Récemment", "Tout voir", "tasks"),
        k.list("conversations récentes", [k.item("Compte rendu client", "Terminée à 9 h 40", { icon: "check", to: "report" }), k.item("Comparatif de fournisseurs", "Terminée hier", { icon: "check", to: "report" })]),
      ],
      footer: [k.button("Nouvelle demande", { icon: "plus", to: "new" })],
    })],
    ["chat", "Conversation", (k) => ({
      header: { title: "Préparer ma réunion", back: true, actions: [["settings", "options"]] },
      body: [
        k.bubble("Prépare ma réunion de 14 h avec l'équipe produit.", true),
        k.bubble("Je relis vos notes et l'agenda. J'ai trouvé 3 sujets ouverts depuis la dernière réunion."),
        k.card("étapes de l'agent", [k.cap("Étapes", "primary"), k.item("Agenda lu", "1 réunion trouvée", { icon: "check", info: true }), k.item("Notes relues", "3 documents", { icon: "check", info: true }), k.item("Envoi de l'ordre du jour", "Attend votre accord", { icon: "clock", to: "approval" })]),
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
      header: { title: "Tâches" },
      tab: 1,
      body: [
        k.chips("Toutes", "En cours", "Terminées"),
        k.card("tâche en cours", [k.row([k.sub("Préparer ma réunion"), k.cap("En cours", "primary")], { role: "titre et état", justify: "between" }), k.progress("avancement", 60), k.cap("3 étapes sur 5")], { to: "chat" }),
        k.list("tâches finies", [k.item("Compte rendu client", "Terminée à 9 h 40", { icon: "check", to: "report" }), k.item("Comparatif de fournisseurs", "Terminée hier", { icon: "check", to: "report" })]),
      ],
    })],
    ["tools", "Outils", (k) => ({
      header: { title: "Outils connectés" },
      tab: 2,
      body: [
        k.body("Choisissez ce que l'agent peut lire et faire.", "muted"),
        k.list("outils", [k.item("E-mail", "Lire, envoyer avec accord", { icon: "mail", right: "Actif", rightColor: "success", to: "tool" }), k.item("Agenda", "Lire et créer", { icon: "calendar", right: "Actif", rightColor: "success", to: "tool" }), k.item("Documents", "Lecture seule", { icon: "book", right: "Actif", rightColor: "success", to: "tool" }), k.item("Paiements", "Jamais sans accord", { icon: "card", right: "Coupé", rightColor: "muted", to: "tool" })]),
        k.button("Ajouter un outil", { kind: "secondary", icon: "plus", to: "new-tool", modal: true }),
      ],
    })],
    noticesPage(["Votre accord est demandé", "Il y a 2 min", "lock", "approval"], ["Tâche terminée", "Compte rendu client, 9 h 40", "check", "tasks"]),
    chatPage("ask", "Demande", "Résumer mes e-mails", "Je peux m'en occuper. Donnez-moi un détail ou une limite, puis je commence.", "Votre précision"),
    chatPage("new", "Nouvelle demande", "Nouvelle demande", "Bonjour ! Dites-moi ce que je dois faire.", "Votre demande"),
    ["report", "Résultat", (k) => ({
      header: { title: "Compte rendu client", back: true },
      body: [k.title("Compte rendu client"), k.cap("Terminée à 9 h 40"), k.card("résultat", [k.sub("Résultat"), k.body("L'agent a terminé. Relisez son travail avant de l'utiliser.")]), k.button("Demander une correction", { kind: "secondary", icon: "chat", to: "new" })],
    })],
    ["tool", "Outil", (k) => ({
      header: { title: "E-mail", back: true },
      body: [k.title("E-mail"), k.cap("Lire, envoyer avec accord"), k.choice("Accès", ["Actif", "Coupé"]), k.choice("Avant d'agir", ["Demander", "Agir seul"])],
    })],
    ["new-tool", "Ajouter un outil", (k) => ({
      header: { title: "Ajouter un outil", back: true },
      body: [k.choice("Outil", ["Tableur", "Site web", "Stockage"]), k.field("Adresse du compte", "vous@exemple.com", "email")],
      footer: [k.button("Connecter", { back: true })],
    })],
    settingsPage("options", "Options", [["Réponses", ["Courtes", "Détaillées"]], ["Demander mon accord", ["Toujours", "Pour les envois", "Jamais"]]]),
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
      header: { title: "Tableau de bord", actions: [["bell", "notifications"]] },
      tab: 0,
      body: [
        k.split([k.stat("Revenu du mois", "12 480 €", "+8 % sur un mois"), k.stat("Clients actifs", "342", "+17 ce mois-ci")], "chiffres clés"),
        k.split([k.stat("Départs", "1,9 %", "-0,4 point"), k.stat("Essais", "56", "12 à relancer", "primary")], "chiffres clés"),
        k.card("revenu par mois", [k.sub("Revenu par mois"), k.bars("graphique en barres du revenu", [["Jan", 7], ["Fév", 8], ["Mar", 8.5], ["Avr", 10], ["Mai", 11.5], ["Juin", 12.5]])]),
        k.section("Activité", "Clients", "customers"),
        k.list("activité récente", [k.item("Atelier Nova", "Passe à l'offre Équipe", { icon: "arrow-up", right: "+49 €", rightColor: "success", to: "customer" }), k.item("Studio Lune", "Commence un essai", { icon: "user", to: "customer" })]),
      ],
    })],
    ["customers", "Clients", (k) => ({
      header: { title: "Clients", actions: [["plus", "new-customer", "modal"]] },
      tab: 1,
      body: [
        k.search("Nom ou e-mail"),
        k.chips("Tous", "Payants", "Essais"),
        k.list("clients", [k.item("Atelier Nova", "Payant, 12 postes", { initials: "AN", to: "customer" }), k.item("Studio Lune", "Essai, 9 jours restants", { initials: "SL", to: "customer" }), k.item("Maison Verte", "Payant, 1 poste", { initials: "MV", to: "customer" }), k.item("Transport Rapide", "Payant, 34 postes", { initials: "TR", to: "customer" })]),
      ],
    })],
    ["customer", "Fiche client", (k) => ({
      header: { title: "Atelier Nova", back: true },
      body: [
        k.row([k.badge("AN", { initials: true, size: 64 }), k.col([k.sub("Atelier Nova"), k.cap("Client depuis mars 2025")])], { role: "identité", gap: 3 }),
        k.split([k.stat("Par mois", "149 €"), k.stat("Postes", "12")], "chiffres du client"),
        k.sub("Factures"),
        k.list("factures", [k.item("Facture de juin", "Payée le 2 juin", { icon: "check", right: "149 €", to: "invoice" }), k.item("Facture de mai", "Payée le 2 mai", { icon: "check", right: "149 €", to: "invoice" })]),
        k.button("Écrire au client", { icon: "mail", to: "write" }),
      ],
    })],
    ["plans", "Abonnement", (k) => {
      const plan = (name: string, price: string, detail: string, action: string, to: string, main = false) =>
        k.card(`offre ${name}`, [k.sub(name), k.title(price, main ? "primary" : "text"), k.body(detail, "muted"), k.button(action, { kind: main ? "primary" : "secondary", to })], main ? { style: { borderWidth: 2, borderColor: "color.primary" } } : {});
      return { header: { title: "Votre offre" }, tab: 2, body: [k.body("Changez d'offre à tout moment, sans engagement.", "muted"), plan("Solo", "19 € / mois", "1 poste, 3 projets", "Choisir Solo", "payment"), plan("Équipe", "49 € / mois", "10 postes, projets illimités, rapports", "Choisir Équipe", "payment", true), plan("Entreprise", "Sur devis", "Connexion unique, assistance dédiée", "Nous contacter", "contact")] };
    }],
    ["team", "Équipe et réglages", (k) => ({
      header: { title: "Équipe" },
      tab: 3,
      body: [
        k.section("Membres"),
        k.list("membres", [k.item("Inès Moreau", "Propriétaire", { initials: "IM", to: "member" }), k.item("Paul Girard", "Éditeur", { initials: "PG", to: "member" }), k.item("Zoé Lambert", "Lecture seule", { initials: "ZL", to: "member" })]),
        k.button("Inviter une personne", { icon: "plus", to: "invite", modal: true }),
        k.section("Réglages"),
        k.list("réglages", [k.item("Notifications", "E-mail et téléphone", { icon: "bell", to: "alerts" }), k.item("Sécurité", "Double authentification", { icon: "lock", to: "security" })]),
      ],
    })],
    noticesPage(["Studio Lune commence un essai", "Il y a 20 min", "user", "customers"], ["12 essais à relancer", "Ce matin", "clock", "customers"]),
    formPage("new-customer", "Nouveau client", [["Nom", "Atelier Nova"], ["E-mail", "contact@exemple.com", "email"]], "Ajouter le client"),
    ["invoice", "Facture", (k) => ({
      header: { title: "Facture de juin", back: true },
      body: [k.card("facture", [k.cap("Montant"), k.title("149 €"), k.cap("Payée le 2 juin", "success")]), k.button("Envoyer par e-mail", { kind: "secondary", icon: "mail", to: "write" })],
    })],
    chatPage("write", "Écrire au client", "Écrire au client", "Bonjour, avez-vous une question sur votre abonnement ?"),
    chatPage("contact", "Nous contacter", "Nous contacter", "Bonjour ! Combien de personnes utiliseront le service ?"),
    ["payment", "Changer d'offre", (k) => ({
      header: { title: "Changer d'offre", back: true },
      body: [k.sub("Moyen de paiement"), k.list("moyens de paiement", [k.item("Carte de l'entreprise", "Se termine par 4242", { icon: "card", right: "Choisie", rightColor: "primary" }), k.item("Prélèvement", "Le 2 de chaque mois", { icon: "refresh" })]), k.cap("Vous pouvez revenir en arrière à tout moment.")],
      footer: [k.button("Confirmer le changement", { to: "changed" })],
    })],
    donePage("changed", "Offre changée", "C'est fait !", "Votre nouvelle offre est active.", ["Retour au tableau de bord", "home"]),
    ["member", "Membre", (k) => ({
      header: { title: "Inès Moreau", back: true },
      body: [k.row([k.badge("IM", { initials: true, size: 64 }), k.sub("Inès Moreau")], { role: "identité", gap: 3 }), k.choice("Accès aux clients", ["Modifier", "Lire", "Aucun"]), k.choice("Accès aux factures", ["Oui", "Non"])],
    })],
    formPage("invite", "Inviter une personne", [["E-mail", "prenom@exemple.com", "email"], ["Message", "Facultatif"]], "Envoyer l'invitation"),
    settingsPage("alerts", "Alertes", [["E-mail", ["Chaque jour", "Chaque semaine", "Jamais"]], ["Téléphone", ["Activé", "Coupé"]]]),
    settingsPage("security", "Sécurité", [["Double authentification", ["Active", "Coupée"]], ["Déconnexion automatique", ["15 min", "1 heure", "Jamais"]]]),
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
      header: { title: "Aujourd'hui", actions: [["search", "search"]] },
      tab: 0,
      body: [
        k.card("avancement du jour", [k.sub("3 tâches sur 5"), k.progress("tâches du jour", 60)]),
        k.sub("À faire"),
        k.list("tâches à faire", [k.item("Relire la proposition", "Projet Site web, 14 h", { icon: "clock", to: "task" }), k.item("Appeler le fournisseur", "Projet Boutique, 16 h", { icon: "phone", to: "task" })]),
        k.sub("Terminé"),
        k.list("tâches terminées", [k.item("Envoyer la facture", "9 h 20", { icon: "check", info: true }), k.item("Préparer la démo", "10 h 45", { icon: "check", info: true })]),
      ],
      footer: [k.button("Ajouter une tâche", { icon: "plus", to: "new", modal: true })],
    })],
    ["task", "Détail de la tâche", (k) => ({
      header: { title: "Tâche", back: true, actions: [["plus", "new", "modal"]] },
      body: [
        k.title("Relire la proposition"),
        k.body("Tout ce qu'il faut pour avancer, au même endroit."),
        k.list("informations", [k.item("Échéance", "Aujourd'hui", { icon: "calendar", info: true }), k.item("Projets", "Voir tous les projets", { icon: "book", to: "projects" }), k.item("Responsable", "Inès Moreau", { icon: "user", info: true })]),
        k.choice("Avancement", ["À faire", "En cours", "Faite"]),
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
      return { header: { title: "Projets", actions: [["plus", "new-project", "modal"]] }, tab: 1, body: [project("Site web", "8 tâches, 3 personnes", 70), project("Boutique", "14 tâches, 2 personnes", 35), project("Déménagement", "5 tâches", 20)] };
    }],
    ["agenda", "Agenda", (k) => ({
      header: { title: "Agenda" },
      tab: 2,
      body: [k.chips("Tout", "Réunions", "Tâches"), k.sub("Mardi 10 juin"), k.list("rendez-vous", [k.item("Point d'équipe", "Réunion, 9 h à 9 h 30", { icon: "users", to: "meeting" }), k.item("Relire la proposition", "Tâche, 14 h", { icon: "clock", to: "task" }), k.item("Appeler le fournisseur", "Tâche, 16 h", { icon: "phone", to: "task" })])],
    })],
    ["meeting", "Réunion", (k) => ({
      header: { title: "Point d'équipe", back: true },
      body: [k.title("Point d'équipe"), k.cap("Réunion, 9 h à 9 h 30"), k.list("participants", [k.item("Inès Moreau", "Organise", { initials: "IM", info: true }), k.item("Paul Girard", "Participe", { initials: "PG", info: true })]), k.choice("Votre réponse", ["Présent", "Peut-être", "Absent"])],
    })],
    ["search", "Recherche", (k) => ({
      header: { title: "Recherche", back: true },
      body: [k.search("Une tâche, un projet"), k.list("toutes les tâches", [k.item("Relire la proposition", "Projet Site web, 14 h", { icon: "clock", to: "task" }), k.item("Appeler le fournisseur", "Projet Boutique, 16 h", { icon: "phone", to: "task" }), k.item("Choisir les photos", "Projet Boutique, demain", { icon: "image", to: "task" }), k.item("Réserver le camion", "Projet Déménagement, lundi", { icon: "truck", to: "task" })])],
    })],
    formPage("new-project", "Nouveau projet", [["Nom du projet", "Site web"], ["Objectif", "Facultatif"]], "Créer le projet"),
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
      header: { title: "Bonjour Inès", actions: [["bell", "notifications"]] },
      tab: 0,
      body: [
        k.hero("solde du compte", [k.cap("Compte courant", "onPrimary"), k.title("2 846,20 €", "onPrimary"), k.cap("Mis à jour à 9 h 12", "onPrimary")]),
        k.split([k.button("Virement", { icon: "send", to: "transfer" }), k.button("Budget", { kind: "secondary", icon: "chart", to: "budget" })], "actions rapides"),
        k.sub("Opérations"),
        k.list("opérations", [k.item("Supermarché", "Aujourd'hui", { icon: "cart", right: "-42,10 €", to: "operation" }), k.item("Salaire", "Hier", { icon: "arrow-up", right: "+2 150,00 €", rightColor: "success", to: "operation" }), k.item("Électricité", "2 juin", { icon: "home", right: "-68,00 €", to: "operation" }), k.item("Restaurant", "1er juin", { icon: "food", right: "-27,50 €", to: "operation" })]),
      ],
    })],
    ["transfer", "Virement", (k) => ({
      header: { title: "Virement", back: true },
      body: [k.sub("Vers"), k.list("bénéficiaires", [k.item("Paul Girard", "Se termine par 0187", { initials: "PG", right: "Choisi", rightColor: "primary" }), k.item("Zoé Lambert", "Se termine par 5520", { initials: "ZL" })]), k.field("Montant", "50,00 €", "number"), k.field("Motif", "Courses du week-end")],
      footer: [k.button("Vérifier le virement", { to: "confirm", modal: true })],
    })],
    ["confirm", "Vérification", (k) => ({
      header: { title: "Vérification", back: true },
      body: [k.badge("lock", { size: 56 }), k.title("Envoyer ce virement ?"), k.list("détail du virement", [k.item("Vers", "Paul Girard", { icon: "user", right: "50,00 €", info: true }), k.item("Motif", "Courses du week-end", { icon: "chat", info: true }), k.item("Depuis", "Compte courant", { icon: "home", info: true }), k.item("Date", "Aujourd'hui, immédiat", { icon: "calendar", info: true })]), k.body("Un virement immédiat ne s'annule pas. Un doute ? Touchez Modifier.", "muted")],
      footer: [k.button("Valider avec mon code", { icon: "lock", to: "sent" }), k.button("Modifier", { kind: "secondary", back: true })],
    })],
    ["budget", "Budget", (k) => ({
      header: { title: "Budget de juin" },
      tab: 1,
      body: [
        k.card("dépenses du mois", [k.cap("Dépensé sur 1 500 €"), k.title("930 €"), k.progress("budget dépensé", 62)]),
        k.card("dépenses par semaine", [k.sub("Par semaine"), k.bars("graphique en barres des dépenses", [["S1", 280], ["S2", 210], ["S3", 320], ["S4", 120]])]),
        k.list("dépenses par catégorie", [k.item("Courses", "Sur 400 €", { icon: "cart", right: "310 €", to: "category" }), k.item("Maison", "Sur 600 €", { icon: "home", right: "420 €", to: "category" }), k.item("Sorties", "Sur 250 €", { icon: "food", right: "200 €", to: "category" })]),
      ],
    })],
    ["card", "Carte", (k) => ({
      header: { title: "Ma carte" },
      tab: 2,
      body: [k.hero("ma carte bancaire", [k.cap("Carte principale", "onPrimary"), k.title("•••• 4242", "onPrimary"), k.cap("Expire en 09/28", "onPrimary")], { gap: 3 }), k.list("réglages de la carte", [k.item("Bloquer la carte", "En cas de perte", { icon: "lock", to: "card-settings" }), k.item("Paiement sans contact", "Autoriser ou couper", { icon: "check", to: "card-settings" }), k.item("Plafond", "Par période de 30 jours", { icon: "chart", to: "card-settings" })]), k.button("Voir mes opérations", { kind: "secondary", to: "home" })],
    })],
    noticesPage(["Salaire reçu", "Hier", "arrow-up", "home"], ["Budget de juin", "Dépensé à 62 %", "chart", "budget"]),
    donePage("sent", "Virement envoyé", "Virement envoyé", "Paul Girard recevra 50,00 € dans quelques instants.", ["Retour à mes comptes", "home"]),
    ["operation", "Opération", (k) => ({
      header: { title: "Supermarché", back: true },
      body: [k.card("opération", [k.cap("Montant"), k.title("42,10 €"), k.sub("Supermarché"), k.cap("Aujourd'hui")]), k.choice("Catégorie", ["Autre", "Courses", "Maison", "Sorties"]), k.button("Signaler un problème", { kind: "secondary", icon: "chat", to: "help" })],
    })],
    chatPage("help", "Aide", "Aide", "Bonjour, quelle opération voulez-vous signaler ?"),
    ["category", "Catégorie", (k) => ({
      header: { title: "Courses", back: true },
      body: [k.card("dépenses de la catégorie", [k.cap("Dépensé ce mois-ci"), k.title("310 €"), k.cap("Sur 400 €")]), k.choice("Me prévenir", ["À 80 %", "À 100 %", "Jamais"])],
    })],
    settingsPage("card-settings", "Réglages de la carte", [["Carte", ["Active", "Bloquée"]], ["Sans contact", ["Actif", "Coupé"]], ["Plafond sur 30 jours", ["600 €", "1 200 €", "2 000 €"]]]),
  ],
});
