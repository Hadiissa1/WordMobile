// Ouvre l'éditeur sur un design vierge, en passant par la page de démarrage.
export async function openBlank(page, url) {
  await page.goto(url);
  await page.getByText("Pas encore décidé").click();
  await page.getByRole("button", { name: "Commencer", exact: true }).click();
  await page.waitForSelector(".badge.ok");
}
