/**
 * Onglet « Vérifier » (étape 12) : au centre, l'écran sur plusieurs téléphones,
 * en clair et en sombre ([`CheckView`]) ; à droite, ce qui est à corriger
 * ([`CheckPanel`]).
 */
import { useEffect, useRef, useState } from "react";
import { fixLabel } from "../check/fix";
import { enlarged, SIZES, themesOf, visibleIn, type Finding, type Fix, type Setup } from "../check/rules";
import type { Theme } from "../model/tokens";
import type { Design, Screen, Tokens } from "../model/types";
import { ScreenView } from "../render/Renderer";
import type { CheckState } from "./useCheck";

export interface CheckLook {
  by: "sizes" | "themes";
  large: boolean;
}

/** L'affichage où ce constat se voit. */
export function lookFor(f: Finding, look: CheckLook): CheckLook {
  if (f.kind === "contrast" || f.kind === "dark") return { by: "themes", large: false };
  if (f.setups) return { by: "sizes", large: f.setups.every((s) => s.large) };
  return look;
}

/** Rouge : à corriger. Les conseils ne s'entourent pas. */
function flaggedIn(findings: Finding[], setup: Setup): Set<string> {
  // Un texte agrandi n'est mesuré que sur deux tailles ; les autres montrent les mêmes éléments.
  const near = (f: Finding) => visibleIn(f, setup) || (setup.large && !!f.setups?.some((s) => s.large) && (!f.theme || f.theme === setup.theme));
  return new Set(findings.filter((f) => f.level === "bad" && near(f)).flatMap((f) => f.ids));
}

export function CheckView({ state, screen, tokens, theme, look, onLook, selected, onSelect }: { state: CheckState; screen: Screen; tokens: Tokens; theme: Theme; look: CheckLook; onLook: (l: CheckLook) => void; selected: string | null; onSelect: (id: string | null) => void }) {
  const themes = themesOf(screen, tokens);
  const shown = look.by === "sizes" ? SIZES.map((size) => ({ size, theme: themes.includes(theme) ? theme : themes[0] })) : themes.map((t) => ({ size: SIZES.find((s) => s.id === screen.device) ?? SIZES[2], theme: t }));
  const width = shown.reduce((sum, s) => sum + s.size.width, 0);
  const height = Math.max(...shown.map((s) => s.size.height));
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.4);
  const count = shown.length;
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const fit = () => setScale(Math.max(0.25, Math.min(1, (el.clientHeight - 76) / height, (el.clientWidth - 32 - count * 16) / width)));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [width, height, count]);

  const findings = state.screens.get(screen) ?? [];
  const seen = look.large ? enlarged(tokens) : tokens;
  return (
    <>
      <div className="check-bar" role="toolbar" aria-label="Affichage vérifié">
        <button type="button" aria-pressed={look.by === "sizes"} onClick={() => onLook({ ...look, by: "sizes" })}>
          Tailles d'écran
        </button>
        <button type="button" aria-pressed={look.by === "themes"} onClick={() => onLook({ ...look, by: "themes" })}>
          Clair et sombre
        </button>
        <label className="checkbox">
          <input type="checkbox" checked={look.large} onChange={(e) => onLook({ ...look, large: e.target.checked })} />
          Texte agrandi (130 %)
        </label>
      </div>
      <div className="canvas check" ref={box} onClick={() => onSelect(null)}>
        {shown.map(({ size, theme: t }) => {
          const flagged = flaggedIn(findings, { size: size.id, theme: t, large: look.large });
          return (
            <figure key={`${size.id} ${t}`} data-check={`${size.id} ${t}`}>
              <div className="check-frame" style={{ width: size.width * scale, height: size.height * scale }}>
                <div style={{ width: size.width, height: size.height, transform: `scale(${scale})`, transformOrigin: "top left" }}>
                  <ScreenView root={screen.root} tokens={seen} theme={t} flagged={flagged} selected={selected} onSelect={onSelect} />
                </div>
              </div>
              <figcaption>
                {look.by === "sizes" ? size.label : t === "dark" ? "Sombre" : "Clair"}
                <span className="small muted">
                  {size.width} × {size.height}
                </span>
              </figcaption>
            </figure>
          );
        })}
      </div>
    </>
  );
}

function Swatch({ color }: { color: string }) {
  return <span className="swatch" style={{ background: color }} title={color} />;
}

function FindingItem({ f, picked, onPick, onFix, onEdit }: { f: Finding; picked: boolean; onPick: () => void; onFix: (fix: Fix) => void; onEdit: () => void }) {
  const { fix } = f;
  return (
    <li className={`check-item ${f.level}${picked ? " picked" : ""}`}>
      {f.ids.length ? (
        <button type="button" className="link" onClick={onPick}>
          <code>{f.ids.slice(0, 3).join(", ")}</code>
          {f.ids.length > 3 ? ` et ${f.ids.length - 3} autre${f.ids.length > 4 ? "s" : ""}` : ""}
        </button>
      ) : null}
      <span className="small">{f.text}</span>
      {fix?.do === "dark" ? (
        <ul className="check-colors small">
          {Object.entries(fix.colors).map(([name, color]) => (
            <li key={name}>
              <Swatch color={color} /> {name}
            </li>
          ))}
        </ul>
      ) : null}
      <span className="note-actions">
        {fix ? (
          <button type="button" onClick={() => onFix(fix)}>
            {fixLabel(fix)}
            {fix.do === "color" ? (
              <>
                {" "}
                <Swatch color={fix.from} /> → <Swatch color={fix.to} />
              </>
            ) : null}
          </button>
        ) : null}
        {f.ids.length ? (
          <button type="button" onClick={onEdit}>
            Modifier
          </button>
        ) : null}
      </span>
    </li>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

export function CheckPanel({ state, design, screenIndex, selected, onPick, onFix, onEdit, onScreen }: { state: CheckState; design: Design; screenIndex: number; selected: string | null; onPick: (f: Finding) => void; onFix: (fix: Fix) => void; onEdit: (f: Finding) => void; onScreen: (index: number) => void }) {
  const screen = design.screens[screenIndex];
  const findings = state.screens.get(screen);
  const bad = findings?.filter((f) => f.level === "bad") ?? [];
  const hints = findings?.filter((f) => f.level === "hint") ?? [];
  const item = (f: Finding) => <FindingItem key={f.key} f={f} picked={!!selected && f.ids.includes(selected)} onPick={() => onPick(f)} onFix={onFix} onEdit={() => onEdit(f)} />;
  const others = design.screens.map((s, index) => ({ s, index, n: state.screens.get(s)?.filter((f) => f.level === "bad").length })).filter((o) => o.index !== screenIndex && o.n);
  return (
    <div className="check-panel">
      <header className="inspector-head">
        <strong>Vérifier</strong>
        <span className="term">{screen.name}</span>
      </header>
      <p className="notice" role="status">
        {!findings ? "Vérification en cours…" : bad.length ? `${plural(bad.length, "problème", "problèmes")} à corriger sur cet écran.` : "Rien à corriger sur cet écran."}
      </p>
      {bad.length ? <ul className="check-list">{bad.map(item)}</ul> : null}
      {state.theme.length ? (
        <>
          <h4>Mode sombre</h4>
          <ul className="check-list">{state.theme.map(item)}</ul>
        </>
      ) : null}
      {hints.length ? (
        <>
          <h4>Conseils</h4>
          <ul className="check-list">{hints.map(item)}</ul>
        </>
      ) : null}
      {design.screens.length > 1 ? (
        <>
          <h4>Autres écrans</h4>
          {others.length ? (
            <ul className="flow-links">
              {others.map(({ s, index, n }) => (
                <li key={s.id}>
                  <span>{s.name}</span>
                  <button type="button" onClick={() => onScreen(index)}>
                    {plural(n!, "problème", "problèmes")}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">{state.running ? "Vérification en cours…" : "Rien à corriger."}</p>
          )}
        </>
      ) : null}
      <p className="muted small">Contrastes (WCAG AA), cinq tailles de téléphone, texte agrandi à 130 %, zones à toucher de 44 points. Une correction s'annule avec Ctrl+Z.</p>
    </div>
  );
}
