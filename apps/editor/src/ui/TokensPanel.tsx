/**
 * Tokens du design : couleurs (claires et sombres), espacements, rayons,
 * polices, rythmes d'animation. Et les préréglages de style, qui remplacent
 * les tokens d'un coup (sauf les animations).
 */
import { useState } from "react";
import type { Design, Tokens } from "../model/types";
import { PRESETS, applyPreset } from "../model/presets";
import { countRefs } from "../model/tokens";
import { EASINGS, MAX_MOTION_MS, withDefaultMotion, type Easing } from "../model/motion";

const NAME = /^[A-Za-z0-9_-]+$/;
const HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900] as const;

export function TokensPanel({ design, onChange }: { design: Design; onChange: (t: Tokens, mergeKey?: string) => void }) {
  const t = design.tokens;
  const used = (ref: string) => countRefs(design.screens, ref);
  return (
    <div className="tokens">
      <section>
        <h4>Préréglages de style</h4>
        <div className="presets">
          {PRESETS.map((p) => (
            <button key={p.id} type="button" className="preset" title={p.direction} onClick={() => onChange(applyPreset(t, p))} data-preset={p.id}>
              <span className="preset-swatches">
                {["background", "surface", "primary", "text"].map((k) => (
                  <span key={k} style={{ background: p.tokens.color[k] }} />
                ))}
              </span>
              <span>{p.name}</span>
            </button>
          ))}
        </div>
        <p className="muted">Les éléments gardent leurs références (color.primary…) : seul le rendu change.</p>
      </section>

      <section>
        <h4>Couleurs</h4>
        <ColorTable
          colors={t.color}
          dark={t.dark?.color ?? {}}
          used={(k) => used(`color.${k}`)}
          onSet={(k, v, which) => {
            if (which === "light") { if (v) onChange({ ...t, color: { ...t.color, [k]: v } }, `token.color.${k}`); }
            else {
              const dark = { ...(t.dark?.color ?? {}) };
              if (v) dark[k] = v;
              else delete dark[k];
              const next: Tokens = { ...t };
              if (Object.keys(dark).length) next.dark = { color: dark };
              else delete next.dark;
              onChange(next, `token.dark.${k}`);
            }
          }}
          onRemove={(k) => {
            const color = { ...t.color };
            delete color[k];
            const next: Tokens = { ...t, color };
            if (t.dark && Object.hasOwn(t.dark.color, k)) {
              const dark = { ...t.dark.color };
              delete dark[k];
              if (Object.keys(dark).length) next.dark = { color: dark };
              else delete next.dark;
            }
            onChange(next);
          }}
          onAdd={(k, v) => onChange({ ...t, color: { ...t.color, [k]: v } })}
        />
      </section>

      <section>
        <h4>Espacements (space.0, space.1…)</h4>
        <div className="space-list">
          {t.space.map((v, i) => (
            <label key={i} className="space-item">
              <span>space.{i}</span>
              <input
                type="number"
                min={0}
                value={v}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (e.target.value === "" || !Number.isFinite(n) || n < 0) return;
                  onChange({ ...t, space: t.space.map((x, j) => (j === i ? n : x)) }, `token.space.${i}`);
                }}
              />
            </label>
          ))}
        </div>
        <div className="row-fields">
          <button type="button" onClick={() => onChange({ ...t, space: [...t.space, (t.space.at(-1) ?? 0) + 8] })}>+ Ajouter</button>
          <button type="button" disabled={t.space.length <= 1} title={used(`space.${t.space.length - 1}`) ? "Ce token est utilisé : le retirer créera des erreurs" : undefined} onClick={() => onChange({ ...t, space: t.space.slice(0, -1) })}>
            − Retirer le dernier
          </button>
        </div>
      </section>

      <section>
        <h4>Rayons (radius)</h4>
        <NumberTable
          values={t.radius}
          prefix="radius"
          used={(k) => used(`radius.${k}`)}
          onSet={(k, v) => onChange({ ...t, radius: { ...t.radius, [k]: v } }, `token.radius.${k}`)}
          onRemove={(k) => {
            const radius = { ...t.radius };
            delete radius[k];
            onChange({ ...t, radius });
          }}
          onAdd={(k) => onChange({ ...t, radius: { ...t.radius, [k]: 8 } })}
        />
      </section>

      <section>
        <h4>Typographie</h4>
        <label className="field">
          <span className="field-label">Police</span>
          <input type="text" value={t.font.family} onChange={(e) => e.target.value.trim() && onChange({ ...t, font: { ...t.font, family: e.target.value } }, "token.font.family")} />
        </label>
        <table className="token-table">
          <thead>
            <tr>
              <th>Variante</th>
              <th>Taille</th>
              <th>Graisse</th>
              <th>Interligne</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(t.font.variants).map(([k, v]) => {
              const setV = (patch: Partial<typeof v>) => {
                const nv = { ...v, ...patch };
                if (nv.lineHeight === undefined) delete nv.lineHeight;
                onChange({ ...t, font: { ...t.font, variants: { ...t.font.variants, [k]: nv } } }, `token.font.${k}`);
              };
              return (
                <tr key={k}>
                  <td>font.{k}</td>
                  <td>
                    <input type="number" min={1} value={v.size} onChange={(e) => Number(e.target.value) > 0 && setV({ size: Number(e.target.value) })} />
                  </td>
                  <td>
                    <select value={v.weight} onChange={(e) => setV({ weight: Number(e.target.value) as (typeof WEIGHTS)[number] })}>
                      {WEIGHTS.map((w) => (
                        <option key={w} value={w}>
                          {w}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input type="number" min={1} value={v.lineHeight ?? ""} onChange={(e) => setV({ lineHeight: e.target.value === "" ? undefined : Number(e.target.value) > 0 ? Number(e.target.value) : v.lineHeight })} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <MotionTokens tokens={t} used={used} onChange={onChange} />
    </div>
  );
}

function ColorTable({ colors, dark, used, onSet, onRemove, onAdd }: { colors: Record<string, string>; dark: Record<string, string>; used: (k: string) => number; onSet: (k: string, v: string | undefined, which: "light" | "dark") => void; onRemove: (k: string) => void; onAdd: (k: string, v: string) => void }) {
  const [name, setName] = useState("");
  const valid = NAME.test(name) && !Object.hasOwn(colors, name);
  return (
    <>
      <table className="token-table color-table">
        <thead>
          <tr>
            <th>Nom</th>
            <th>Clair</th>
            <th>Sombre</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {Object.entries(colors).map(([k, v]) => (
            <tr key={k}>
              <td title={`${used(k)} utilisation(s)`}>color.{k}</td>
              <td>
                <HexCell value={v} onChange={(nv) => nv && onSet(k, nv, "light")} label={`color.${k} clair`} />
              </td>
              <td>
                <HexCell value={dark[k]} optional onChange={(nv) => onSet(k, nv, "dark")} label={`color.${k} sombre`} />
              </td>
              <td>
                <button type="button" className="icon-btn" aria-label={`Retirer color.${k}`} title={used(k) ? `Utilisée ${used(k)} fois : la retirer créera des erreurs` : "Retirer"} onClick={() => onRemove(k)}>
                  ✕
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row-fields">
        <input type="text" placeholder="nouvelle couleur (ex. accent)" value={name} onChange={(e) => setName(e.target.value)} aria-label="Nom de la nouvelle couleur" />
        <button
          type="button"
          disabled={!valid}
          onClick={() => {
            onAdd(name, "#888888");
            setName("");
          }}
        >
          + Ajouter
        </button>
      </div>
    </>
  );
}

function HexCell({ value, onChange, optional, label }: { value: string | undefined; onChange: (v: string | undefined) => void; optional?: boolean; label: string }) {
  if (value === undefined)
    return optional ? (
      <button type="button" className="link" onClick={() => onChange("#111111")}>
        + sombre
      </button>
    ) : null;
  return (
    <span className="hex-cell">
      <input type="color" aria-label={label} value={value.length === 7 ? value : "#000000"} onChange={(e) => onChange(e.target.value.toUpperCase())} />
      <input
        type="text"
        aria-label={`${label} (hex)`}
        defaultValue={value}
        key={value}
        className="hex"
        onBlur={(e) => {
          if (HEX.test(e.target.value)) onChange(e.target.value.toUpperCase());
          else e.target.value = value;
        }}
      />
      {optional ? (
        <button type="button" className="icon-btn" aria-label={`Retirer ${label}`} title="Retirer la couleur sombre" onClick={() => onChange(undefined)}>
          ✕
        </button>
      ) : null}
    </span>
  );
}

function NumberTable({ values, prefix, used, onSet, onRemove, onAdd }: { values: Record<string, number>; prefix: string; used: (k: string) => number; onSet: (k: string, v: number) => void; onRemove: (k: string) => void; onAdd: (k: string) => void }) {
  const [name, setName] = useState("");
  const valid = NAME.test(name) && !Object.hasOwn(values, name);
  return (
    <>
      <div className="space-list">
        {Object.entries(values).map(([k, v]) => (
          <label key={k} className="space-item">
            <span title={`${used(k)} utilisation(s)`}>
              {prefix}.{k}
            </span>
            <input type="number" min={0} value={v} onChange={(e) => e.target.value !== "" && Number(e.target.value) >= 0 && onSet(k, Number(e.target.value))} />
            <button type="button" className="icon-btn" aria-label={`Retirer ${prefix}.${k}`} title={used(k) ? `Utilisé ${used(k)} fois : le retirer créera des erreurs` : "Retirer"} onClick={() => onRemove(k)}>
              ✕
            </button>
          </label>
        ))}
      </div>
      <div className="row-fields">
        <input type="text" placeholder="nouveau nom (ex. xl)" value={name} onChange={(e) => setName(e.target.value)} aria-label={`Nom du nouveau ${prefix}`} />
        <button
          type="button"
          disabled={!valid}
          onClick={() => {
            onAdd(name);
            setName("");
          }}
        >
          + Ajouter
        </button>
      </div>
    </>
  );
}

/** Rythmes d'animation (tokens motion.*) : durée en ms et courbe. */
function MotionTokens({ tokens: t, used, onChange }: { tokens: Tokens; used: (ref: string) => number; onChange: (t: Tokens, mergeKey?: string) => void }) {
  const motion = t.motion ?? {};
  const entries = Object.entries(motion);
  const [name, setName] = useState("");
  const set = (k: string, patch: Partial<{ duration: number; easing: Easing }>) => onChange({ ...t, motion: { ...motion, [k]: { ...motion[k], ...patch } } }, `token.motion.${k}`);
  const nameOk = NAME.test(name) && !Object.hasOwn(motion, name);
  return (
    <section className="motion-tokens">
      <h4>Rythmes d'animation (motion)</h4>
      {entries.length === 0 ? (
        <>
          <p className="muted">Aucun rythme : ajoutez ceux par défaut pour animer les éléments.</p>
          <button type="button" onClick={() => onChange(withDefaultMotion(t))}>
            Ajouter les rythmes par défaut
          </button>
        </>
      ) : (
        <>
          <table className="token-table">
            <thead>
              <tr>
                <th>Rythme</th>
                <th>Durée (ms)</th>
                <th>Courbe</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {entries.map(([k, v]) => {
                const n = used(`motion.${k}`);
                return (
                  <tr key={k}>
                    <td>motion.{k}</td>
                    <td>
                      <input
                        type="number"
                        aria-label={`motion.${k} : durée`}
                        min={0}
                        max={MAX_MOTION_MS}
                        step={10}
                        value={v.duration}
                        onChange={(e) => {
                          const d = Number(e.target.value);
                          if (e.target.value !== "" && Number.isInteger(d) && d >= 0 && d <= MAX_MOTION_MS) set(k, { duration: d });
                        }}
                      />
                    </td>
                    <td>
                      <select aria-label={`motion.${k} : courbe`} value={v.easing} onChange={(e) => set(k, { easing: e.target.value as Easing })}>
                        {EASINGS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={n > 0}
                        title={n > 0 ? `Utilisé ${n} fois : retirez d'abord les animations qui s'en servent` : "Retirer"}
                        onClick={() => {
                          const next = { ...motion };
                          delete next[k];
                          onChange({ ...t, motion: next });
                        }}
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="row-fields">
            <input type="text" aria-label="Nom du nouveau rythme" placeholder="ex. sheet" value={name} onChange={(e) => setName(e.target.value)} />
            <button
              type="button"
              disabled={!nameOk}
              onClick={() => {
                onChange({ ...t, motion: { ...motion, [name]: { duration: 250, easing: "ease-out" } } });
                setName("");
              }}
            >
              + Ajouter
            </button>
          </div>
        </>
      )}
      <p className="muted">Gardez les animations courtes (150 à 400 ms). Claude Code les traduit dans la techno du projet et respecte le réglage « réduire les animations ».</p>
    </section>
  );
}
