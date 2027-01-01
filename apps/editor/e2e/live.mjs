// Les mêmes gestes, sur l'aperçu de l'éditeur (live.e2e.mjs) et sur
// l'application React Native générée (scripts/check-live.mjs) : ce qui marche
// dans l'un marche dans l'autre.
//   el(id)  : l'élément du design, sur l'écran affiché
//   text(t) : un texte de l'écran affiché
import assert from "node:assert/strict";

const gone = (l) => l.waitFor({ state: "detached" });

/** Modèle e-commerce, écran d'accueil affiché. */
export async function tryShop({ el, text, shot }) {
  const search = () => el("recherche").locator("input");
  await search().fill("BASKET");
  await text("Baskets blanches").waitFor();
  await gone(text("Pull en laine"));
  // La ligne vide a disparu avec ses deux cartes.
  await gone(el("produits-2"));
  await shot("recherche");

  // Rien ici, mais le catalogue l'a : le résultat ouvre la fiche.
  await search().fill("lampe");
  await text("Aucun résultat ici pour « lampe ».").waitFor();
  await text("Lampe de bureau").click();
  await el("ajouter-au-panier").waitFor();
  // La fiche est celle de la lampe.
  await el("header").getByText("Lampe de bureau", { exact: true }).waitFor();
  await text("45,00 €").waitFor();

  // Le cœur s'allume, une couleur se choisit, puis retour : la recherche est restée.
  await el("header").getByLabel("heart").first().click();
  await el("noir").click();
  await shot("fiche");
  await el("header").getByLabel("Retour").click();
  await text("Aucun résultat ici pour « lampe ».").waitFor();
  assert.equal(await search().inputValue(), "lampe");
  await search().fill("");
  await text("Pull en laine").waitFor();

  // Les filtres du catalogue, puis filtre et recherche ensemble.
  await el("tabbar").getByText("Catalogue").click();
  await el("sport").click();
  await text("Tapis de sport").waitFor();
  await gone(text("Lampe de bureau"));
  await shot("filtre");
  await search().fill("haltères");
  await gone(text("Tapis de sport"));
  await text("Haltères en fonte").waitFor();
  await el("tout").click();
  await search().fill("");

  // Chaque article a sa fiche et son cœur : celui de la lampe est resté allumé.
  const lit = () => el("header").locator('[aria-pressed="true"], [aria-selected="true"]');
  await text("Veste légère").click();
  await text("89,00 €").waitFor();
  assert.equal(await lit().count(), 0);
  await el("header").getByLabel("Retour").click();
  await text("Lampe de bureau").click();
  await lit().waitFor();

  // C'est la lampe qui va dans le panier, puis le sac ; quantité, prix et totaux suivent.
  await el("ajouter-au-panier").click();
  await text("Lampe de bureau").waitFor();
  await text("45,00 €").waitFor();
  assert.equal(await text("124,70 €").count(), 2);
  await el("tabbar").getByText("Catalogue").click();
  await text("Sac en toile").click();
  await el("ajouter-au-panier").click();
  await text("Marin, quantité 2").waitFor();
  await text("79,80 €").waitFor();
  assert.equal(await text("164,60 €").count(), 2);
  await shot("panier");
  await el("icon-trash-2").click();
  await gone(text("Haltères en fonte"));
  await el("passer-au-paiement").click();
  await text("Payer 124,80 €").waitFor();
  // Toucher un moyen de paiement le choisit.
  await el("choisi").waitFor();
  await el("paiement-a-la-livraison-2").click();
  await gone(el("choisi"));
  await el("choisi.paiement-a-la-livraison-2").waitFor();
  assert.equal(await text("Choisi").count(), 1);
  await shot("paiement");
  await el("header").getByLabel("Retour").click();
  await tryKeptShop({ el, text });
}

/** Le panier tel que laissé par `tryShop`. */
export async function tryKeptShop({ el, text }) {
  await el("tabbar").getByText("Panier").click();
  await text("Marin, quantité 2").waitFor();
  await text("Lampe de bureau").waitFor();
  await gone(text("Haltères en fonte"));
}

/** Le sac en noir a sa propre ligne ; une fois payé, le panier est vide. Après `tryKeptShop`. */
export async function tryPaidShop({ el, text }) {
  await el("tabbar").getByText("Catalogue").click();
  await text("Sac en toile").click();
  await el("noir").click();
  await el("ajouter-au-panier").click();
  await text("Noir, quantité 1").waitFor();
  await text("Marin, quantité 2").waitFor();
  await el("passer-au-paiement").click();
  await text("Payer 164,70 €").click();
  await text("Merci !").waitFor();
  await text("164,70 €").waitFor();
  await el("retour-a-l-accueil").click();
  await el("tabbar").getByText("Panier").click();
  await text("Votre panier est vide.").waitFor();
}

/** Modèle de livraison de repas, liste des restaurants affichée : un « + » ajoute le plat, les totaux suivent, payer vide le panier. */
export async function tryMeals({ el, text, shot }) {
  await text("Le Four à Bois").click();
  await el("desserts").click();
  await gone(text("Burrata"));
  await el("tout").click();
  await el("icon-plus").click();
  await el("icon-plus-4").click();
  await text("Voir le panier, 40,90 €").waitFor();
  await shot("plats");
  await text("Voir le panier, 40,90 €").click();
  await text("Quantité 2").waitFor();
  await text("Burrata").waitFor();
  await text("40,90 €").waitFor();
  await el("icon-trash-2").click();
  await gone(text("Quatre fromages"));
  await text("28,90 €").waitFor();
  await shot("panier-repas");
  await el("passer-la-commande").click();
  await text("Payer 28,90 €").click();
  await text("Arrivée dans 18 min").waitFor();
  await el("tabbar").getByText("Panier").click();
  await text("Votre panier est vide.").waitFor();
}

/** Modèle de santé, accueil affiché : le soignant, l'heure et le motif suivent jusqu'aux rendez-vous et à l'accueil. */
export async function tryBooking({ el, text, shot }) {
  await text("Dr Paul Girard").click();
  await el("11-h-40").click();
  await el("prendre-rendez-vous").click();
  await text("Dernière étape").waitFor();
  await text("Dr Paul Girard").waitFor();
  await text("Jeudi 12 juin à 11 h 40").waitFor();
  await el("champ-motif").locator("input").fill("Mal de dents");
  await shot("rendez-vous-choisi");
  await el("confirmer").click();
  await el("voir-mes-rendez-vous").click();
  await text("Jeudi 12 juin à 11 h 40").waitFor();
  await text("Mal de dents").waitFor();
  assert.equal(await text("Dr Inès Moreau").count(), 0);
  await shot("rendez-vous-pris");
  await tryKeptBooking({ el, text });
}
/** Le rendez-vous de `tryBooking`, rappelé à l'accueil. */
export async function tryKeptBooking({ el, text }) {
  await el("tabbar").getByText("Accueil").click();
  await text("Jeudi 12 juin à 11 h 40").waitFor();
  assert.equal(await text("Jeudi 12 juin à 9 h 15").count(), 0);
}

/** Modèle de banque, comptes affichés : bénéficiaire et montant suivent ; ce qu'on n'a pas tapé reste comme dessiné. */
export async function tryTransfer({ el, text, shot }) {
  await el("virement").click();
  await text("Zoé Lambert").click();
  await el("champ-montant").locator("input").fill("80");
  await el("verifier-le-virement").click();
  await text("Envoyer ce virement ?").waitFor();
  await text("Zoé Lambert").waitFor();
  await text("80,00 €").waitFor();
  await text("Courses du week-end").waitFor();
  await shot("virement");
  await el("valider-avec-mon-code").click();
  await text("Zoé Lambert recevra 80,00 € dans quelques instants.").waitFor();
}

/** Modèle de messagerie, liste des discussions affichée. */
export async function tryChat({ el, text, shot }) {
  await el("recherche").locator("input").fill("zoe");
  await text("Zoé Lambert").first().click();
  const field = el("champ-message").locator("input");
  await field.fill("J'arrive !");
  await el("icon-send").click();
  await text("J'arrive !").waitFor();
  assert.equal(await field.inputValue(), "");
  await field.fill("Garde-moi une place.");
  await field.press("Enter");
  await text("Garde-moi une place.").waitFor();
  await shot("message");

  // Une autre discussion porte le nom touché, et garde ses propres messages.
  const back = () => el("header").getByLabel("Retour").click();
  const named = (name) => el("header").getByText(name, { exact: true }).waitFor();
  await back();
  await el("recherche").locator("input").fill("");
  await text("Paul Girard").click();
  await named("Paul Girard");
  await gone(text("J'arrive !"));
  await back();

  // La fiche est celle de la personne, et « Écrire » mène à sa discussion.
  await el("tabbar").getByText("Contacts").click();
  await text("Paul Girard").click();
  await named("Contact");
  await text("Paul Girard").waitFor();
  await text("PG").waitFor();
  await text("Vu à 10 h 30").waitFor();
  await gone(text("Zoé Lambert"));
  await shot("contact");
  await el("ecrire").click();
  await named("Paul Girard");
  await back();
  await back();

  // Un formulaire ajoute sa ligne à la liste ; la recherche la trouve comme les autres.
  await el("header").getByLabel("plus").first().click();
  await el("champ-nom").locator("input").fill("Camille Durand");
  await el("champ-telephone").locator("input").fill("06 12 34 56 78");
  await el("enregistrer-le-contact").click();
  await text("Camille Durand").waitFor();
  await text("06 12 34 56 78").waitFor();
  await shot("contact-ajoute");
  // Touchée, elle ouvre sa propre fiche, puis sa propre discussion.
  await text("Camille Durand").click();
  await el("ecrire").waitFor();
  await text("06 12 34 56 78").last().waitFor();
  assert.equal(await text("CD").last().isVisible(), true);
  await shot("fiche-ajoutee");
  await el("ecrire").click();
  await named("Camille Durand");
  await back();
  await back();
  await el("recherche").locator("input").fill("camille");
  await gone(text("Paul Girard"));
  await text("Camille Durand").waitFor();
  assert.equal(await text("Aucun résultat ici pour « camille ».").count(), 0);
  await el("recherche").locator("input").fill("paul");
  await text("Paul Girard").waitFor();
  await gone(text("Camille Durand"));
  await el("recherche").locator("input").fill("");
  // Sans nom, rien n'est ajouté.
  await el("header").getByLabel("plus").first().click();
  await el("enregistrer-le-contact").click();
  await text("Camille Durand").waitFor();
  assert.equal(await text("06 00 00 00 00").count(), 0);
}

/** Les messages de `tryChat`, après un départ et un retour. */
export async function tryKeptChat({ el, text }) {
  await text("Zoé Lambert").first().click();
  await text("J'arrive !").waitFor();
  await text("Garde-moi une place.").waitFor();
  await el("header").getByLabel("Retour").click();
  await el("tabbar").getByText("Contacts").click();
  await text("06 12 34 56 78").waitFor();
  await el("contacts").getByLabel("Retirer Camille Durand").click();
  await gone(text("Camille Durand"));
}
