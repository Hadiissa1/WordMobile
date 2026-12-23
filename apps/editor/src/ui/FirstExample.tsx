/**
 * L'exemple de la première visite, repris du prototype de Hadi
 * (design/WordMobile-Studio.html, « Mission 01 / Lancer une boutique ») :
 * six étapes qui se jouent sur la page du langage, sans ouvrir le studio.
 */
import { useState } from "react";
import { ModelArt } from "./ModelArt";

const STEPS = [
  { title: "Choisir TypeScript", detail: "Créer une app React Native.", note: "Lina choisit la carte TypeScript. Claude Code écrira donc son app en React Native.", next: "Ouvrir le modèle" },
  { title: "Ouvrir E-commerce", detail: "Utiliser la fiche Sac Horizon.", note: "La boutique est déjà dessinée : trois écrans reliés, prêts à modifier.", next: "Sélectionner le bouton" },
  { title: "Sélectionner le bouton", detail: "Cliquer sur «\u00a0Ajouter au panier\u00a0».", note: "Seul ce bouton est choisi : la photo, le titre et le prix restent inchangés.", next: "Appliquer le style" },
  { title: "Appliquer le style", detail: "Vérifier le bouton violet et arrondi.", note: "Le bouton devient violet et arrondi. On le fait à la main, ou on le demande à l'IA.", next: "Tester le panier" },
  { title: "Tester le panier", detail: "Confirmer la commande fictive.", note: "L'aperçu marche comme une vraie app. Touchez «\u00a0Valider la commande\u00a0» dans le téléphone.", next: "Exporter le brief" },
  { title: "Exporter le brief", detail: "Vérifier le langage et les livrables.", note: "Claude Code reçoit ce message et refait les écrans dans le vrai projet de Lina.", next: "Revoir depuis le début" },
];
const [SELECT, STYLE, TEST, EXPORT] = [2, 3, 4, 5];

const BRIEF: [string, string][] = [
  ["Langage", "TypeScript, React Native"],
  ["Écrans", "Sac Horizon → Mon panier → Commande confirmée"],
  ["Changement", "Bouton principal : violet, arrondi"],
  ["Livrables", "Le design en JSON et les consignes pour Claude Code"],
];

export function FirstExample() {
  const [step, setStep] = useState(0);
  const [paid, setPaid] = useState(false);
  const go = (to: number) => {
    setPaid(false);
    setStep(to % STEPS.length);
  };
  const { title, note, next } = STEPS[step];
  return (
    <div className="example">
      <ol className="example-steps">
        {STEPS.map((s, i) => (
          <li key={s.title}>
            <button type="button" aria-labelledby={`exemple-${i}`} aria-describedby={`exemple-${i}-detail`} aria-current={i === step ? "step" : undefined} onClick={() => go(i)}>
              <span className="example-number" aria-hidden="true">
                0{i + 1}
              </span>
              <span>
                <strong id={`exemple-${i}`}>{s.title}</strong>
                <span id={`exemple-${i}-detail`}>{s.detail}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
      <div className="example-stage">
        <div className="example-show" role="group" aria-label="Exemple">
          {step === 0 ? (
            <div className="example-language">
              <span className="start-tile violet" aria-hidden="true">
                TS
              </span>
              <strong>TypeScript</strong>
              <span>React Native</span>
            </div>
          ) : step === EXPORT ? (
            <div className="example-brief">
              <strong>Brief de l'Atelier</strong>
              <dl>
                {BRIEF.map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : (
            <Phone step={step} paid={paid} onButton={() => (step === TEST ? (paid ? go(EXPORT) : setPaid(true)) : go(step + 1))} />
          )}
        </div>
        <div className="example-note">
          <div role="status">
            <span className="example-count">
              Étape {step + 1} sur {STEPS.length}
            </span>
            <h3>{title}</h3>
            <p>{note}</p>
          </div>
          <button type="button" onClick={() => go(step + 1)}>
            {next} {step === EXPORT ? "↺" : "→"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Phone({ step, paid, onButton }: { step: number; paid: boolean; onButton: () => void }) {
  const cart = step === TEST;
  const styled = step >= STYLE;
  return (
    <div className="example-phone">
      <div className="example-bar">
        <strong>Atelier</strong>
        <span>{cart ? (paid ? "03" : "02") : "01"} / 03</span>
      </div>
      {cart ? (
        <span className={`example-badge${paid ? " ok" : ""}`} aria-hidden="true">
          {paid ? "✓" : "1"}
        </span>
      ) : (
        <ModelArt id="ecommerce" />
      )}
      <span className="example-kind">{cart ? (paid ? "Terminé" : "Récapitulatif") : "E-commerce"}</span>
      <strong className="example-title">{cart ? (paid ? "Commande confirmée" : "Mon panier") : "Sac Horizon"}</strong>
      {paid ? null : <span className="example-price">{cart ? "Total 89 €" : "89 €"}</span>}
      <span className="example-text">{cart ? (paid ? "Votre colis est en préparation." : "Sac Horizon × 1") : "Toile recyclée · Sable"}</span>
      <button type="button" className={`example-buy${styled ? " styled" : ""}${step === SELECT ? " selected" : ""}`} onClick={onButton}>
        {cart ? (paid ? "Voir le brief" : "Valider la commande") : "Ajouter au panier"}
      </button>
    </div>
  );
}
