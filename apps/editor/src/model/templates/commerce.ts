/** Modèles : boutique, livraison de repas, voyage, immobilier. */
import { template, type Kit } from "./kit";
import { callPage, chatPage, donePage, formPage, noticesPage, settingsPage, sharePage } from "./pages";

/** Le rayon se lit sur la carte : la recherche et les filtres s'en servent. */
const product = (k: Kit, name: string, shelf: string, price: string) =>
  k.card("carte produit", [k.image(`Photo : ${name}`, 120), k.body(name), k.cap(shelf), k.text(price, "subtitle", "primary")], { to: "product", gap: 2, style: { padding: "space.3" } });

export const ecommerce = template({
  id: "ecommerce",
  name: "E-commerce",
  description: "Boutique en ligne : catalogue, fiche produit, panier et paiement.",
  project: "Ma boutique",
  theme: { primary: "#C2410C", onPrimary: "#FFFFFF", tint: "#FFEDE2", background: "#FAF8F6", font: "Inter", radius: 14, dark: { primary: "#FDA36B", onPrimary: "#2B1003", tint: "#3A2114" } },
  tabs: [["Accueil", "home", "home"], ["Catalogue", "search", "catalog"], ["Panier", "cart", "cart"], ["Compte", "user", "account"]],
  screens: [
    ["home", "Accueil", (k) => ({
      header: { title: "Ma boutique", actions: [["bell", "notifications"]] },
      tab: 0,
      body: [
        k.search("Chercher un article"),
        k.hero("bannière promotionnelle", [k.title("-30 % sur la rentrée", "onPrimary"), k.body("Jusqu'à dimanche, sur une sélection d'articles.", "onPrimary"), k.button("Voir les offres", { kind: "secondary", to: "catalog" })]),
        k.section("Nouveautés", "Tout voir", "catalog"),
        k.split([product(k, "Sac en toile", "Mode", "39,90 €"), product(k, "Baskets blanches", "Mode", "74,00 €")], "produits"),
        k.split([product(k, "Montre fine", "Mode", "119,00 €"), product(k, "Pull en laine", "Mode", "59,90 €")], "produits"),
      ],
    })],
    ["catalog", "Catalogue", (k) => ({
      header: { title: "Catalogue" },
      tab: 1,
      body: [
        k.search("Chercher un article"),
        k.chips("Tout", "Mode", "Maison", "Sport"),
        k.split([product(k, "Lampe de bureau", "Maison", "45,00 €"), product(k, "Coussin en lin", "Maison", "24,90 €")], "produits"),
        k.split([product(k, "Gourde isotherme", "Sport", "19,90 €"), product(k, "Tapis de sport", "Sport", "34,00 €")], "produits"),
        k.split([product(k, "Veste légère", "Mode", "89,00 €"), product(k, "Sac en toile", "Mode", "39,90 €")], "produits"),
      ],
    })],
    ["product", "Fiche produit", (k) => ({
      header: { title: "Sac en toile", back: true, actions: ["heart", ["share", "share", "modal"]] },
      body: [
        k.image("Photo du sac en toile", 280),
        k.row([k.title("39,90 €", "primary"), k.row([k.icon("star", { color: "primary", size: 18 }), k.cap("4,7 (128 avis)")], { role: "note", gap: 1 })], { role: "prix et note", justify: "between" }),
        k.body("Choisi pour durer, vérifié avant chaque envoi. Une question ? Notre équipe vous répond en moins de 24 heures."),
        k.sub("Couleur"),
        k.chips("Sable", "Noir", "Olive"),
        k.list("livraison", [k.item("Livraison offerte", "Chez vous sous 3 jours", { icon: "truck", info: true }), k.item("Retour gratuit", "Pendant 30 jours", { icon: "refresh", info: true })]),
      ],
      footer: [k.button("Ajouter au panier", { icon: "cart", to: "cart" })],
    })],
    ["cart", "Panier", (k) => ({
      header: { title: "Panier" },
      tab: 2,
      body: [
        k.list("articles du panier", [k.item("Sac en toile", "Sable, quantité 1", { icon: "bag", right: "39,90 €", remove: true }), k.item("Gourde isotherme", "Bleu, quantité 2", { icon: "bag", right: "39,80 €", remove: true })]),
        k.card("récapitulatif", [
          k.row([k.body("Sous-total", "muted"), k.body("79,70 €")], { role: "sous-total", justify: "between" }),
          k.row([k.body("Livraison", "muted"), k.body("Offerte", "success")], { role: "livraison", justify: "between" }),
          k.row([k.sub("Total"), k.sub("79,70 €")], { role: "total", justify: "between" }),
        ]),
        k.button("Passer au paiement", { to: "checkout" }),
        k.button("Continuer mes achats", { kind: "ghost", to: "catalog" }),
      ],
    })],
    ["checkout", "Paiement", (k) => ({
      header: { title: "Paiement", back: true },
      body: [
        k.sub("Adresse de livraison"),
        k.field("Nom complet", "Camille Martin"),
        k.field("Adresse", "12 rue des Lilas, Lyon"),
        k.sub("Moyen de paiement"),
        k.list("moyens de paiement", [k.item("Carte bancaire", "Se termine par 4242", { icon: "card", right: "Choisi", rightColor: "primary" }), k.item("Paiement à la livraison", "En espèces ou par carte", { icon: "truck" })]),
      ],
      footer: [k.button("Payer 79,70 €", { icon: "lock", to: "confirmation", modal: true })],
    })],
    ["confirmation", "Commande confirmée", (k) => ({
      body: [
        k.col([k.badge("check", { size: 88 }), k.title("Merci !"), k.body("Votre commande est confirmée. Vous recevrez un e-mail quand elle partira.", "muted")], { role: "confirmation", gap: 4, align: "center", style: { padding: { y: "space.7" } } }),
        k.card("commande", [k.cap("Commande nº 1042"), k.sub("79,70 €"), k.cap("Livraison : 12 rue des Lilas, Lyon"), k.cap("Arrivée prévue jeudi", "success")]),
        k.button("Retour à l'accueil", { to: "home" }),
      ],
    })],
    ["account", "Compte", (k) => ({
      header: { title: "Mon compte", actions: [["settings", "settings"]] },
      tab: 3,
      body: [
        k.row([k.badge("CM", { initials: true, size: 64 }), k.col([k.sub("Camille Martin"), k.cap("camille@exemple.com")])], { role: "identité", gap: 3 }),
        k.list("menu du compte", [k.item("Mes commandes", "2 commandes", { icon: "truck", to: "orders" }), k.item("Mes favoris", "3 articles", { icon: "heart", to: "favorites" }), k.item("Mes adresses", "Maison et bureau", { icon: "pin", to: "addresses" }), k.item("Mes cartes", "2 cartes enregistrées", { icon: "card", to: "cards" })]),
        k.button("Se déconnecter", { kind: "secondary", to: "login" }),
      ],
    })],
    noticesPage(["Votre commande est partie", "Il y a 2 h", "truck", "orders"], ["-30 % sur la rentrée", "Hier", "star", "catalog"]),
    sharePage(),
    settingsPage("settings", "Réglages", [["Alertes", ["Toutes", "Commandes", "Aucune"]], ["Langue", ["Français", "Anglais", "Arabe"]]], (k) => [k.button("Supprimer mon compte", { kind: "ghost", to: "login" })]),
    ["orders", "Mes commandes", (k) => ({
      header: { title: "Mes commandes", back: true },
      body: [k.list("commandes", [k.item("Commande nº 1041", "En route", { icon: "truck", right: "64,90 €", to: "order" }), k.item("Commande nº 1036", "Livrée le 3 juin", { icon: "check", right: "119,00 €", to: "order" })])],
    })],
    ["order", "Détail de la commande", (k) => ({
      header: { title: "Commande nº 1041", back: true },
      body: [k.card("commande passée", [k.cap("Montant payé"), k.title("64,90 €"), k.cap("En route", "success")]), k.list("suivi", [k.item("Adresse", "12 rue des Lilas, Lyon", { icon: "pin", info: true }), k.item("Une question ?", "Écrire au service client", { icon: "chat", to: "help" })])],
    })],
    chatPage("help", "Service client", "Service client", "Bonjour ! Comment pouvons-nous vous aider ?"),
    ["favorites", "Mes favoris", (k) => ({
      header: { title: "Mes favoris", back: true },
      body: [k.list("articles favoris", [k.item("Sac en toile", "Mode", { icon: "bag", right: "39,90 €", to: "product" }), k.item("Lampe de bureau", "Maison", { icon: "home", right: "45,00 €", to: "product" }), k.item("Veste légère", "Mode", { icon: "bag", right: "89,00 €", to: "product" })])],
    })],
    ["addresses", "Mes adresses", (k) => ({
      header: { title: "Mes adresses", back: true },
      body: [k.body("Touchez l'adresse à utiliser.", "muted"), k.list("adresses", [k.item("Maison", "12 rue des Lilas, Lyon", { icon: "home", right: "Choisie", rightColor: "primary" }), k.item("Bureau", "4 place Bellecour, Lyon", { icon: "pin" })]), k.button("Ajouter une adresse", { kind: "secondary", icon: "plus", to: "new-address", modal: true })],
    })],
    formPage("new-address", "Nouvelle adresse", [["Nom", "Maison"], ["Rue", "12 rue des Lilas"], ["Ville", "Lyon"]], "Enregistrer l'adresse"),
    ["cards", "Mes cartes", (k) => ({
      header: { title: "Mes cartes", back: true },
      body: [k.body("Touchez la carte à utiliser.", "muted"), k.list("cartes", [k.item("Carte personnelle", "Se termine par 4242", { icon: "card", right: "Choisie", rightColor: "primary" }), k.item("Carte du bureau", "Se termine par 1881", { icon: "card" })]), k.button("Ajouter une carte", { kind: "secondary", icon: "plus", to: "new-card", modal: true })],
    })],
    formPage("new-card", "Nouvelle carte", [["Numéro de carte", "0000 0000 0000 0000", "number"], ["Expiration", "MM/AA"]], "Enregistrer la carte"),
    ["login", "Connexion", (k) => ({
      body: [k.title("À bientôt !"), k.body("Reconnectez-vous pour retrouver vos commandes.", "muted"), k.field("E-mail", "vous@exemple.com", "email"), k.field("Mot de passe", "8 caractères au moins", "password"), k.button("Se connecter", { to: "home" }), k.button("Mot de passe oublié ?", { kind: "ghost", to: "forgot" }), k.button("Créer un compte", { kind: "ghost", to: "signup" })],
    })],
    ["forgot", "Mot de passe oublié", (k) => ({
      header: { title: "Mot de passe oublié", back: true },
      body: [k.body("Écrivez votre e-mail : vous recevrez un lien pour en choisir un nouveau.", "muted"), k.field("E-mail", "vous@exemple.com", "email"), k.button("Recevoir le lien", { back: true })],
    })],
    ["signup", "Créer un compte", (k) => ({
      header: { title: "Créer un compte", back: true },
      body: [k.body("Pour suivre vos commandes et les retrouver.", "muted"), k.field("Nom complet", "Camille Martin"), k.field("E-mail", "vous@exemple.com", "email"), k.field("Mot de passe", "8 caractères au moins", "password"), k.button("Créer mon compte", { to: "home" })],
    })],
  ],
});

const dish = (k: Kit, name: string, detail: string, price: string, o: { add?: boolean; remove?: boolean }) => k.item(name, detail, { icon: "food", right: price, ...o });

export const food = template({
  id: "food",
  name: "Livraison de repas",
  description: "Restaurants, menu, panier, paiement et suivi du livreur.",
  project: "À table",
  theme: { primary: "#B4232C", onPrimary: "#FFFFFF", tint: "#FDE9E7", background: "#FBF8F5", font: "Nunito", radius: 18, dark: { primary: "#FF9C94", onPrimary: "#33070A", tint: "#3B1B1C" } },
  tabs: [["Accueil", "home", "home"], ["Panier", "cart", "cart"], ["Suivi", "truck", "tracking"], ["Profil", "user", "profile"]],
  screens: [
    ["home", "Restaurants", (k) => {
      const place = (name: string, detail: string) => k.card("carte restaurant", [k.image(`Photo : ${name}`, 130), k.sub(name), k.cap(detail)], { to: "restaurant", gap: 1, style: { padding: "space.3" } });
      return {
        tab: 0,
        body: [
          k.row([k.icon("pin", { color: "primary" }), k.col([k.cap("Livrer à"), k.sub("12 rue des Lilas")])], { role: "adresse de livraison" }),
          k.search("Un plat, un restaurant"),
          k.chips("Tout", "Pizza", "Sushi", "Burger", "Salade"),
          k.section("Près de chez vous"),
          place("Le Four à Bois", "Pizza, 20 à 30 min, livraison 1,90 €"),
          place("Maki Maison", "Sushi, 25 à 35 min, livraison offerte"),
          place("Le Comptoir", "Burger, 15 à 25 min, livraison 2,50 €"),
          place("Côté Jardin", "Salade, 15 à 20 min, livraison offerte"),
        ],
      };
    }],
    ["restaurant", "Menu", (k) => ({
      header: { title: "Le Four à Bois", back: true, actions: ["heart"] },
      body: [
        k.image("Photo du restaurant", 160),
        k.row([k.icon("star", { color: "primary", size: 18 }), k.body("4,8"), k.cap("Ouvert jusqu'à 22 h 30")], { role: "note et horaires" }),
        k.chips("Tout", "Pizzas", "Entrées", "Desserts"),
        k.list("plats", [dish(k, "Margherita", "Pizza, tomate et basilic", "9,50 €", { add: true }), dish(k, "Quatre fromages", "Pizza, crème et fromages", "12,00 €", { add: true }), dish(k, "Végétarienne", "Pizza, légumes grillés", "11,50 €", { add: true }), dish(k, "Burrata", "Entrée à partager", "8,00 €", { add: true }), dish(k, "Tiramisu", "Dessert fait maison", "5,00 €", { add: true })]),
      ],
      footer: [k.button("Voir le panier, 23,40 €", { icon: "cart", to: "cart" })],
    })],
    ["cart", "Panier", (k) => ({
      header: { title: "Panier" },
      tab: 1,
      body: [
        k.list("plats commandés", [dish(k, "Margherita", "Quantité 1", "9,50 €", { remove: true }), dish(k, "Quatre fromages", "Quantité 1", "12,00 €", { remove: true })]),
        k.field("Note pour le restaurant", "Sans olives, merci"),
        k.card("total", [
          k.row([k.body("Livraison", "muted"), k.body("1,90 €")], { role: "frais", justify: "between" }),
          k.row([k.sub("Total"), k.sub("23,40 €")], { role: "total", justify: "between" }),
        ]),
        k.button("Passer la commande", { to: "checkout" }),
        k.button("Ajouter un plat", { kind: "ghost", to: "restaurant" }),
      ],
    })],
    ["checkout", "Paiement", (k) => ({
      header: { title: "Paiement", back: true },
      body: [
        k.sub("Livrer à"),
        k.list("adresses de livraison", [k.item("Maison", "12 rue des Lilas", { icon: "home", right: "Choisie", rightColor: "primary" }), k.item("Bureau", "4 place Bellecour", { icon: "pin" })]),
        k.sub("Moyen de paiement"),
        k.list("moyens de paiement", [k.item("Carte bancaire", "Se termine par 4242", { icon: "card", right: "Choisi", rightColor: "primary" }), k.item("À la livraison", "En espèces ou par carte", { icon: "truck" })]),
      ],
      footer: [k.button("Payer 23,40 €", { icon: "lock", to: "tracking", modal: true })],
    })],
    ["tracking", "Suivi", (k) => ({
      header: { title: "Suivi de la commande" },
      tab: 2,
      body: [
        k.image("Carte avec la position du livreur", 240),
        k.title("Arrivée dans 18 min"),
        k.progress("avancement de la livraison", 65),
        k.list("étapes", [k.item("Commande acceptée", "19 h 02", { icon: "check", info: true }), k.item("Repas préparé", "19 h 15", { icon: "check", info: true }), k.item("En route", "Samir arrive à vélo", { icon: "truck", info: true })]),
        k.button("Appeler le livreur", { kind: "secondary", icon: "phone", to: "call", modal: true }),
      ],
    })],
    ["profile", "Profil", (k) => ({
      header: { title: "Profil" },
      tab: 3,
      body: [
        k.row([k.badge("LB", { initials: true, size: 64 }), k.col([k.sub("Lina Benali"), k.cap("lina@exemple.com")])], { role: "identité", gap: 3 }),
        k.list("menu du profil", [k.item("Mes adresses", "Maison, bureau", { icon: "pin", to: "addresses" }), k.item("Moyens de paiement", "2 cartes", { icon: "card", to: "cards" }), k.item("Restaurants favoris", "2 adresses", { icon: "heart", to: "favorites" })]),
      ],
    })],
    callPage("Samir, livreur"),
    ["addresses", "Mes adresses", (k) => ({
      header: { title: "Mes adresses", back: true },
      body: [k.list("adresses", [k.item("Maison", "12 rue des Lilas", { icon: "home", right: "Choisie", rightColor: "primary" }), k.item("Bureau", "4 place Bellecour", { icon: "pin" })]), k.button("Ajouter une adresse", { kind: "secondary", icon: "plus", to: "new-address", modal: true })],
    })],
    formPage("new-address", "Nouvelle adresse", [["Rue", "12 rue des Lilas"], ["Ville", "Lyon"], ["Consigne pour le livreur", "Code, étage"]], "Enregistrer l'adresse"),
    ["cards", "Moyens de paiement", (k) => ({
      header: { title: "Moyens de paiement", back: true },
      body: [k.list("cartes", [k.item("Carte personnelle", "Se termine par 4242", { icon: "card", right: "Choisie", rightColor: "primary" }), k.item("Titres-restaurant", "Se termine par 7310", { icon: "food" })]), k.button("Ajouter une carte", { kind: "secondary", icon: "plus", to: "new-card", modal: true })],
    })],
    formPage("new-card", "Nouvelle carte", [["Numéro de carte", "0000 0000 0000 0000", "number"], ["Expiration", "MM/AA"]], "Enregistrer la carte"),
    ["favorites", "Restaurants favoris", (k) => ({
      header: { title: "Restaurants favoris", back: true },
      body: [k.list("favoris", [k.item("Le Four à Bois", "Pizza, 20 à 30 min", { icon: "food", to: "restaurant" }), k.item("Maki Maison", "Sushi, 25 à 35 min", { icon: "food", to: "restaurant" })])],
    })],
  ],
});

export const travel = template({
  id: "travel",
  name: "Voyage et réservation",
  description: "Recherche de séjour, fiche logement, réservation et voyages.",
  project: "Escales",
  theme: { primary: "#0F6E84", onPrimary: "#FFFFFF", tint: "#DFF2F5", background: "#F6FAFA", font: "Inter", radius: 16, dark: { primary: "#74D0E3", onPrimary: "#03252D", tint: "#133039" } },
  tabs: [["Explorer", "search", "home"], ["Voyages", "calendar", "trips"], ["Profil", "user", "profile"]],
  screens: [
    ["home", "Explorer", (k) => {
      const stay = (name: string, place: string, price: string) => k.card("carte logement", [k.image(`Photo : ${name}`, 170), k.row([k.sub(name), k.body(price, "primary")], { role: "nom et prix", justify: "between" }), k.cap(place)], { to: "stay", gap: 1, style: { padding: "space.3" } });
      return {
        tab: 0,
        body: [k.title("Où partez-vous ?"), k.search("Ville, région, pays"), k.chips("Tout", "Mer", "Montagne", "Ville"), stay("Maison du port", "Mer, Marseille, 4 voyageurs", "110 € / nuit"), stay("Chalet des pins", "Montagne, Annecy, 6 voyageurs", "165 € / nuit"), stay("Loft des quais", "Ville, Lyon, 2 voyageurs", "95 € / nuit")],
      };
    }],
    ["stay", "Logement", (k) => ({
      header: { title: "Maison du port", back: true, actions: ["heart", ["share", "share", "modal"]] },
      body: [
        k.image("Photo du logement", 240),
        k.title("Maison du port"),
        k.row([k.icon("pin", { color: "muted", size: 18 }), k.body("Mer, Marseille, 4 voyageurs", "muted")], { role: "lieu", gap: 1 }),
        k.body("Un logement lumineux et calme, avec tout le nécessaire pour un court ou un long séjour."),
        k.split([k.stat("Chambres", "3"), k.stat("Lits", "4"), k.stat("Note", "4,9")], "chiffres du logement"),
        k.list("équipements", [k.item("Wi-Fi rapide", "Fibre partout", { icon: "check", info: true }), k.item("Cuisine équipée", "Four, lave-vaisselle", { icon: "check", info: true })]),
      ],
      footer: [k.button("Réserver, 110 € / nuit", { to: "booking", modal: true })],
    })],
    ["booking", "Réservation", (k) => ({
      header: { title: "Réservation", back: true },
      body: [
        k.split([k.field("Arrivée", "12 juillet"), k.field("Départ", "16 juillet")], "dates"),
        k.field("Voyageurs", "2 adultes"),
        k.card("détail du prix", [
          k.row([k.body("4 nuits à 110 €", "muted"), k.body("440 €")], { role: "nuits", justify: "between" }),
          k.row([k.body("Ménage", "muted"), k.body("45 €")], { role: "ménage", justify: "between" }),
          k.row([k.sub("Total"), k.sub("485 €")], { role: "total", justify: "between" }),
        ]),
        k.cap("Annulation gratuite jusqu'à 7 jours avant l'arrivée."),
      ],
      footer: [k.button("Confirmer la réservation", { to: "trips" })],
    })],
    ["trips", "Mes voyages", (k) => ({
      header: { title: "Mes voyages" },
      tab: 1,
      body: [
        k.sub("À venir"),
        k.card("voyage à venir", [k.image("Photo du séjour", 140), k.sub("Maison du port"), k.cap("Du 12 juillet au 16 juillet, 2 adultes"), k.cap("Confirmé", "success"), k.button("Écrire à l'hôte", { kind: "secondary", icon: "chat", to: "messages" })]),
        k.sub("Passés"),
        k.list("voyages passés", [k.item("Annecy", "Février, 3 nuits", { icon: "pin", to: "trip" }), k.item("Lisbonne", "Octobre, 5 nuits", { icon: "pin", to: "trip" })]),
      ],
    })],
    ["profile", "Profil", (k) => ({
      header: { title: "Profil", actions: [["settings", "settings"]] },
      tab: 2,
      body: [
        k.row([k.badge("NR", { initials: true, size: 64 }), k.col([k.sub("Noah Rossi"), k.cap("Membre depuis 2024")])], { role: "identité", gap: 3 }),
        k.list("menu du profil", [k.item("Mes favoris", "2 logements", { icon: "heart", to: "favorites" }), k.item("Paiements", "Cartes et reçus", { icon: "card", to: "payments" }), k.item("Messages", "Échanges avec les hôtes", { icon: "chat", to: "messages" })]),
      ],
    })],
    sharePage(),
    ["trip", "Voyage passé", (k) => ({
      header: { title: "Annecy", back: true },
      body: [k.image("Photo du voyage", 200), k.title("Annecy"), k.cap("Février, 3 nuits"), k.body("Ce voyage est terminé. Envie d'y retourner ?", "muted"), k.button("Chercher un séjour", { to: "home" })],
    })],
    ["favorites", "Mes favoris", (k) => ({
      header: { title: "Mes favoris", back: true },
      body: [k.list("logements favoris", [k.item("Maison du port", "Mer, Marseille, 4 voyageurs", { icon: "heart", right: "110 €", to: "stay" }), k.item("Loft des quais", "Ville, Lyon, 2 voyageurs", { icon: "heart", right: "95 €", to: "stay" })])],
    })],
    ["payments", "Paiements", (k) => ({
      header: { title: "Paiements", back: true },
      body: [k.sub("Carte à utiliser"), k.list("cartes", [k.item("Carte personnelle", "Se termine par 4242", { icon: "card", right: "Choisie", rightColor: "primary" }), k.item("Carte du bureau", "Se termine par 1881", { icon: "card" })]), k.sub("Reçus"), k.list("reçus", [k.item("Séjour à Annecy", "Payé le 2 février", { icon: "check", info: true }), k.item("Séjour à Lisbonne", "Payé le 9 octobre", { icon: "check", info: true })])],
    })],
    ["messages", "Messages", (k) => ({
      header: { title: "Messages", back: true },
      body: [k.list("discussions", [k.item("Hélène, Maison du port", "Les clés sont chez le gardien", { icon: "user", to: "chat" }), k.item("Marc, Chalet des pins", "Merci de votre visite", { icon: "user", to: "chat" })])],
    })],
    chatPage("chat", "Discussion", "Hélène, Maison du port", "Bonjour ! Une question sur votre séjour ?"),
    settingsPage("settings", "Réglages", [["Alertes", ["Toutes", "Voyages", "Aucune"]], ["Monnaie", ["Euro", "Dollar", "Dinar"]]]),
  ],
});

export const realEstate = template({
  id: "real-estate",
  name: "Immobilier",
  description: "Annonces, fiche du bien, demande de visite et favoris.",
  project: "Clé en main",
  theme: { primary: "#2F5D3A", onPrimary: "#FFFFFF", tint: "#E5F0E6", background: "#F8F9F5", font: "Inter", radius: 10, dark: { primary: "#9BD3A7", onPrimary: "#0C2413", tint: "#1D3123" } },
  tabs: [["Annonces", "home", "home"], ["Favoris", "heart", "favorites"], ["Visites", "calendar", "visits"]],
  screens: [
    ["home", "Annonces", (k) => {
      const ad = (name: string, detail: string, price: string) => k.card("carte annonce", [k.image(`Photo : ${name}`, 160), k.text(price, "subtitle", "primary"), k.body(name), k.cap(detail)], { to: "listing", gap: 1, style: { padding: "space.3" } });
      return { header: { title: "Annonces" }, tab: 0, body: [k.search("Ville ou type de bien"), k.chips("Tout", "Appartement", "Maison", "Neuf"), ad("Appartement avec balcon", "Nantes, 3 pièces, 68 m²", "285 000 €"), ad("Maison avec jardin", "Rezé, 5 pièces, 112 m²", "398 000 €"), ad("Appartement en résidence", "Neuf, Saint-Herblain, 2 pièces", "219 000 €")] };
    }],
    ["listing", "Fiche du bien", (k) => ({
      header: { title: "Fiche du bien", back: true, actions: ["heart", ["share", "share", "modal"]] },
      body: [
        k.image("Photo du séjour", 240),
        k.title("285 000 €", "primary"),
        k.sub("Appartement avec balcon"),
        k.cap("Nantes, 3 pièces, 68 m²"),
        k.split([k.stat("Énergie", "B"), k.stat("Cave", "Oui"), k.stat("Vélos", "2")], "chiffres du bien"),
        k.body("Séjour lumineux, cuisine ouverte et chambres au calme. Cave et place de vélo comprises.", "muted"),
        k.list("autour", [k.item("Tramway", "À 3 minutes à pied", { icon: "pin", info: true }), k.item("École", "À 6 minutes à pied", { icon: "book", info: true })]),
      ],
      footer: [k.button("Demander une visite", { icon: "calendar", to: "request", modal: true })],
    })],
    ["request", "Demande de visite", (k) => ({
      header: { title: "Demander une visite", back: true },
      body: [k.sub("Choisissez un créneau"), k.chips("Jeudi", "Mardi", "Samedi"), k.field("Nom", "Votre nom"), k.field("Téléphone", "06 00 00 00 00"), k.field("Message", "Je souhaite visiter ce bien")],
      footer: [k.button("Envoyer la demande", { to: "sent" })],
    })],
    ["favorites", "Favoris", (k) => ({
      header: { title: "Favoris" },
      tab: 1,
      body: [k.list("biens favoris", [k.item("Appartement avec balcon", "Nantes, 285 000 €", { icon: "home", to: "listing" }), k.item("Maison avec jardin", "Rezé, 398 000 €", { icon: "home", to: "listing" })])],
    })],
    ["visits", "Visites", (k) => ({
      header: { title: "Mes visites" },
      tab: 2,
      body: [k.card("prochaine visite", [k.cap("Prochaine visite", "primary"), k.sub("Jeudi à 17 h 30"), k.body("Appartement avec balcon, Nantes")], { to: "listing" }), k.list("visites passées", [k.item("Studio rénové", "Visité le 3 juin", { icon: "calendar", info: true })])],
    })],
    sharePage(),
    donePage("sent", "Demande envoyée", "Demande envoyée", "L'agence vous répond dans la journée.", ["Voir mes visites", "visits"]),
  ],
});
