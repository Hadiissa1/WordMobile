// Ouvre l'éditeur sur un design vierge, en passant par la page de démarrage.
export async function openBlank(page, url) {
  await page.goto(`${url}/langage`);
  await page.getByText("Je ne sais pas").click();
  await page.getByRole("button", { name: "Commencer", exact: true }).click();
  await page.waitForSelector(".badge.ok");
}

/** Montre les outils du studio rangés derrière « Plus ». */
export async function moreTools(page) {
  // Le studio d'abord : compter trop tôt laisserait les outils rangés.
  await page.getByRole("tablist", { name: "Outils" }).waitFor();
  const more = page.getByRole("button", { name: "Plus", exact: true });
  if (await more.count()) await more.click();
}

/** Le nom des pages, sans le texte de leurs vignettes. */
export const pageNames = (nav) => nav.getByRole("button").evaluateAll((all) => all.map((b) => (b.querySelector(":scope > span:last-child") ?? b).textContent));
