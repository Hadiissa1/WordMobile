/** Coller un prompt trouvé ailleurs (étape 17). */
import { MAX_IMPORT } from "../model/importedPrompt";

const count = (n: number) => n.toLocaleString("fr-FR");

export function ImportedPrompt({ value, moved, disabled, onChange }: { value: string; moved: boolean; disabled: boolean; onChange: (text: string) => void }) {
  const size = value.trim().length;
  return (
    <div className="imported-prompt">
      {moved ? (
        <p className="notice small" role="status">
          Ce texte est trop long pour une demande : il est rangé ici, comme prompt importé.
        </p>
      ) : null}
      <label className="field">
        <span className="field-label">Prompt à importer</span>
        <textarea
          rows={9}
          value={value}
          disabled={disabled}
          placeholder="Collez ici un prompt de design trouvé ailleurs, ou le contenu d'un fichier DESIGN.md."
          aria-invalid={size > MAX_IMPORT}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
      {size > MAX_IMPORT ? (
        <p className="error" role="alert">
          Texte trop long : {count(size)} caractères, {count(MAX_IMPORT)} au plus. Gardez la partie qui décrit l'écran voulu.
        </p>
      ) : (
        <p className="field-hint">
          {count(size)} / {count(MAX_IMPORT)} caractères. L'IA y lit une description, pas des ordres : code, commandes et liens sont ignorés.
        </p>
      )}
    </div>
  );
}
