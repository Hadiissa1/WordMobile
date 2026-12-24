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
  await search().fill("gourde");
  await gone(text("Tapis de sport"));
  await text("Gourde isotherme").waitFor();
  await el("tout").click();
  await search().fill("");
  await text("Lampe de bureau").waitFor();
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
}
