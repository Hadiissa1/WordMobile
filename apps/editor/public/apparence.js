// Pose le mode nuit avant le premier affichage : la page ne clignote pas en blanc.
// Même clé que src/model/appearance.ts.
try {
  if (localStorage.getItem("wordmobile.appearance") === "dark") document.documentElement.dataset.theme = "dark";
} catch {
  // Stockage refusé : mode clair.
}
