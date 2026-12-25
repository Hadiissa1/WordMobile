/** Champs de formulaire du panneau de propriétés. */
import { useEffect, useId, useState, type ReactNode } from "react";

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );
}

export function TextInput({ label, value, onChange, multiline, placeholder, hint, list }: { label: string; value: string; onChange: (v: string) => void; multiline?: boolean; placeholder?: string; hint?: string; list?: string }) {
  return (
    <Field label={label} hint={hint}>
      {multiline ? (
        <textarea value={value} placeholder={placeholder} rows={3} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input type="text" value={value} placeholder={placeholder} list={list} onChange={(e) => onChange(e.target.value)} />
      )}
    </Field>
  );
}

/** Champ validé à la sortie (ex. id) : la saisie en cours n'est appliquée que si elle est valide. */
export function CommitInput({ label, value, onCommit, hint }: { label: string; value: string; onCommit: (v: string) => boolean; hint?: string }) {
  const [draft, setDraft] = useState(value);
  const [bad, setBad] = useState(false);
  useEffect(() => {
    setDraft(value);
    setBad(false);
  }, [value]);
  const commit = () => {
    if (draft === value) return;
    const ok = onCommit(draft);
    setBad(!ok);
  };
  return (
    <Field label={label} hint={bad ? "Id déjà pris ou invalide (lettres, chiffres, _ et -)." : hint}>
      <input
        type="text"
        className={bad ? "invalid" : undefined}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") setDraft(value);
        }}
      />
    </Field>
  );
}

export function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T | ""; options: { value: T | ""; label: string }[]; onChange: (v: T | "") => void }) {
  return (
    <Field label={label}>
      <select value={value} onChange={(e) => onChange(e.target.value as T | "")}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

/** Un choix qui se voit : une tuile par valeur ; toucher la tuile choisie l'enlève. */
export function Choices({ label, value, options, onChange }: { label: string; value: string | undefined; options: { value: string; label: string; picture: ReactNode }[]; onChange: (v: string | undefined) => void }) {
  return (
    <div className="field" role="group" aria-label={label}>
      <span className="field-label">{label}</span>
      <div className="choices">
        {options.map((o) => (
          <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value === value ? undefined : o.value)}>
            <span aria-hidden="true">{o.picture}</span>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function NumberInput({ label, value, onChange, min, max, step }: { label: string; value: number | undefined; onChange: (v: number | undefined) => void; min?: number; max?: number; step?: number }) {
  return (
    <Field label={label}>
      <input
        type="number"
        value={value ?? ""}
        min={min}
        max={max}
        step={step ?? 1}
        onChange={(e) => {
          if (e.target.value === "") return onChange(undefined);
          const n = Number(e.target.value);
          if (Number.isFinite(n)) onChange(n);
        }}
      />
    </Field>
  );
}

export function Checkbox({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  const id = useId();
  return (
    <div className="checkbox">
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <label htmlFor={id}>{label}</label>
    </div>
  );
}

const HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

const NAMES: Record<string, string> = {
  "color.primary": "Couleur principale",
  "color.onPrimary": "Texte sur la couleur principale",
  "color.secondary": "Couleur secondaire",
  "color.accent": "Couleur d'accent",
  "color.background": "Fond de l'écran",
  "color.primaryTint": "Teinte de la couleur principale",
  "color.tint": "Teinte de la couleur principale",
  "color.surface": "Fond des cartes",
  "color.text": "Texte",
  "color.muted": "Texte discret",
  "color.border": "Bordure",
  "color.danger": "Erreur",
  "color.error": "Erreur",
  "color.success": "Réussite",
  "color.warning": "Attention",
  "font.display": "Très grand titre",
  "font.title": "Grand titre",
  "font.subtitle": "Sous-titre",
  "font.body": "Texte normal",
  "font.label": "Étiquette",
  "font.caption": "Petit texte",
  "radius.none": "Aucun",
  "radius.sm": "Petit",
  "radius.md": "Moyen",
  "radius.lg": "Grand",
  "radius.xl": "Très grand",
  "radius.full": "Rond",
  "radius.pill": "Rond",
};

/** Nom lisible d'une valeur du thème ; un nom inconnu, propre au projet, reste tel quel. */
export const tokenName = (ref: string): string => NAMES[ref] ?? ref.replace(/^space\./, "Espace ").replace(/^(color|font|radius)\./, "");

/** Les couleurs du thème qui se voient différentes ; celle qui est choisie reste. */
export function shownColors(refs: string[], resolve: (ref: string) => string | undefined, chosen?: string): string[] {
  const color = (r: string) => (resolve(r) ?? r).toUpperCase();
  return refs.filter((r) => r === chosen || !refs.some((x) => x !== r && color(x) === color(r) && (x === chosen || refs.indexOf(x) < refs.indexOf(r))));
}

/** Couleur : un token `color.*` (conseillé) ou une valeur hex. */
export function ColorInput({ label, value, refs, resolve, onChange, swatches }: { label: string; value: string | undefined; refs: string[]; swatches?: boolean; resolve: (v: string) => string | undefined; onChange: (v: string | undefined) => void }) {
  const isRef = value !== undefined && value.startsWith("color.");
  const mode = value === undefined ? "" : isRef ? value : "custom";
  const preview = value ? resolve(value) : undefined;
  const field = (
    <Field label={label}>
      <div className="row-fields">
        <span className="swatch" style={{ background: preview ?? "transparent" }} />
        <select
          value={mode}
          onChange={(e) => {
            const v = e.target.value;
            if (v === "") onChange(undefined);
            else if (v === "custom") onChange(preview && HEX.test(preview) ? preview.toUpperCase() : "#000000");
            else onChange(v);
          }}
        >
          <option value="">—</option>
          {refs.map((r) => (
            <option key={r} value={r}>
              {tokenName(r)}
            </option>
          ))}
          {isRef && !refs.includes(value) ? <option value={value}>{tokenName(value)} (inconnu)</option> : null}
          <option value="custom">Couleur libre…</option>
        </select>
        {mode === "custom" ? <HexInput value={value!} onChange={onChange} /> : null}
      </div>
    </Field>
  );
  if (!swatches) return field;
  return (
    <div className="color-choice">
      {field}
      <div className="swatches" role="group" aria-label={`${label} : couleurs du thème`}>
        {shownColors(refs, resolve, value).map((r) => (
          <button key={r} type="button" aria-pressed={value === r} aria-label={`Couleur : ${tokenName(r)}`} title={tokenName(r)} style={{ background: resolve(r) }} onClick={() => onChange(value === r ? undefined : r)} />
        ))}
      </div>
    </div>
  );
}

function HexInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <>
      <input type="color" value={value.length === 7 ? value : "#000000"} onChange={(e) => onChange(e.target.value.toUpperCase())} aria-label="Choisir la couleur" />
      <input
        type="text"
        className={HEX.test(draft) ? "hex" : "hex invalid"}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          if (HEX.test(e.target.value)) onChange(e.target.value.toUpperCase());
        }}
      />
    </>
  );
}

/** Dimension : token `space.*` / `radius.*`, nombre de points, ou `fill` / `hug`. */
export function SizeInput({ label, value, refs, onChange, allowFillHug }: { label: string; value: string | number | undefined; refs: string[]; onChange: (v: string | number | undefined) => void; allowFillHug?: boolean }) {
  const mode = value === undefined ? "" : typeof value === "number" ? "number" : value;
  return (
    <Field label={label}>
      <div className="row-fields">
        <select
          value={mode}
          onChange={(e) => {
            const v = e.target.value;
            if (v === "") onChange(undefined);
            else if (v === "number") onChange(typeof value === "number" ? value : 16);
            else onChange(v);
          }}
        >
          <option value="">—</option>
          {allowFillHug ? (
            <>
              <option value="fill">toute la place</option>
              <option value="hug">selon le contenu</option>
            </>
          ) : null}
          {refs.map((r) => (
            <option key={r} value={r}>
              {tokenName(r)}
            </option>
          ))}
          {typeof value === "string" && value !== "fill" && value !== "hug" && !refs.includes(value) ? <option value={value}>{tokenName(value)} (inconnu)</option> : null}
          <option value="number">Valeur en points…</option>
        </select>
        {typeof value === "number" ? (
          <input
            type="number"
            min={0}
            value={value}
            className="num"
            onChange={(e) => {
              const n = Number(e.target.value);
              if (e.target.value !== "" && Number.isFinite(n) && n >= 0) onChange(n);
            }}
          />
        ) : null}
      </div>
    </Field>
  );
}
