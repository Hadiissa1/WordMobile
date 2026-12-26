/** Panneau de propriétés de l'élément sélectionné. */
import type { Element, Screen, Style, Tokens } from "../model/types";
import { CONTAINER_TYPES, isContainer, type ContainerType } from "../model/types";
import { colorRefs, fontRefs, resolveColor, sizeRefs, type Theme } from "../model/tokens";
import { photoName } from "../model/photoFiles";
import { usePhotoUrl } from "../photos/folder";
import { renameElement, updateElement, updateStyle, type Patch } from "../model/tree";
import { ICON_NAMES } from "../render/icons";
import { actionOf, hasAction, iconOf, TRANSITIONS, type HeaderAction, type Transition } from "../model/links";
import { enterEffects, MAX_MOTION_MS, MAX_STAGGER_MS, motionFields, motionRefs, LOOP_EFFECTS, type EnterEffect, type LoopEffect } from "../model/motion";
import { ChartEditor, DiagramEditor, DrawingEditor, SceneEditor, TableEditor } from "./VisualEditors";
import { PageThumb } from "./PagesPanel";
import { Checkbox, Choices, ColorInput, CommitInput, NumberInput, Select, SizeInput, TextInput, tokenName } from "./fields";

export interface InspectorProps {
  root: Element;
  el: Element;
  tokens: Tokens;
  theme: Theme;
  /** Applique un nouvel arbre. `mergeKey` regroupe les frappes en une seule étape d'annulation. */
  commit: (root: Element, mergeKey?: string, select?: string) => void;
  /** Ajoute au design les rythmes d'animation par défaut (onglet Animation). */
  onAddMotion?: () => void;
  /** Écrans du design, pour les liens. */
  screens: Screen[];
  /** Montrer en image la page ouverte. */
  thumbs?: boolean;
  /** Crée la page que l'élément n'a pas encore. Absent : tout y mène déjà quelque part. */
  onCreatePage?: () => void;
  /** Ouvre le dossier « Photos » pour cette image. */
  onPhoto?: (id: string) => void;
}

/** Une page du design : sa vignette se montre quand un élément l'ouvre. */
export interface LinkTarget {
  id: string;
  name: string;
}

const TYPE_NAMES: Record<Element["type"], string> = {
  column: "Colonne",
  row: "Ligne",
  card: "Carte",
  list: "Liste",
  text: "Texte",
  button: "Bouton",
  input: "Champ",
  image: "Image",
  icon: "Icône",
  header: "Barre de titre",
  tabbar: "Barre d'onglets",
  drawing: "Dessin 2D",
  scene: "Scène 3D",
  chart: "Graphique",
  table: "Tableau",
  diagram: "Diagramme",
};

export function typeName(t: Element["type"]): string {
  return TYPE_NAMES[t];
}

/** Onglet Animation : les mouvements de l'élément sélectionné. */
export function MotionPanel({ root, el, tokens, commit, onAddMotion }: Pick<InspectorProps, "root" | "el" | "tokens" | "commit" | "onAddMotion">) {
  return (
    <div className="inspector">
      <header className="inspector-head">
        <strong>{TYPE_NAMES[el.type]}</strong>
        <span className="term">{el.id}</span>
      </header>
      <MotionSection el={el} tokens={tokens} set={(patch, field) => commit(updateElement(root, el.id, patch), `${el.id}:${field}`)} onAddMotion={onAddMotion} />
    </div>
  );
}

export function Inspector({ root, el, tokens, theme, commit, screens, thumbs, onCreatePage, onPhoto }: InspectorProps) {
  const set = (patch: Patch, field: string) => commit(updateElement(root, el.id, patch), `${el.id}:${field}`);
  const setStyle = (patch: Patch, field: string) => commit(updateStyle(root, el.id, patch), `${el.id}:style.${field}`);
  const style: Style = el.style ?? {};
  const cRefs = colorRefs(tokens);
  const sRefs = sizeRefs(tokens);
  const resolve = (v: string) => resolveColor(tokens, v, theme);
  const opened = screens.find((s) => s.id === actionOf(el)?.navigate);

  return (
    <div className="inspector">
      <header className="inspector-head">
        <strong>{TYPE_NAMES[el.type]}</strong>
      </header>

      <section>
        <h4>Contenu</h4>
        <Specific key={el.id} el={el} root={root} tokens={tokens} theme={theme} set={set} setStyle={setStyle} commit={commit} onPhoto={onPhoto} />
      </section>

      <LinkSection el={el} screens={screens} set={set} />
      {thumbs && opened ? (
        <div className="opened-page">
          <PageThumb screen={opened} tokens={tokens} theme={theme} width={44} height={62} />
          <span>Ouvre « {opened.name} »</span>
        </div>
      ) : null}
      {onCreatePage ? (
        <section>
          <p className="muted small">{el.type === "tabbar" || el.type === "header" ? "Une partie ne mène encore nulle part." : "Ne mène encore nulle part."}</p>
          <button type="button" onClick={onCreatePage}>
            {el.type === "tabbar" || el.type === "header" ? "＋ Créer les pages manquantes" : "＋ Créer sa page"}
          </button>
        </section>
      ) : null}

      <section>
        <h4>Style</h4>
        <ColorInput swatches label="Fond" value={style.bg} refs={cRefs} resolve={resolve} onChange={(v) => setStyle({ bg: v }, "bg")} />
        <ColorInput swatches label="Couleur du texte / de l'icône" value={style.color} refs={cRefs} resolve={resolve} onChange={(v) => setStyle({ color: v }, "color")} />
        <SizeInput label="Arrondi" value={style.radius} refs={sRefs} onChange={(v) => setStyle({ radius: v }, "radius")} />
        <Select
          label="Ombre"
          value={style.shadow ?? ""}
          options={[
            { value: "", label: "—" },
            { value: "none", label: "aucune" },
            { value: "sm", label: "légère" },
            { value: "md", label: "moyenne" },
            { value: "lg", label: "forte" },
          ]}
          onChange={(v) => setStyle({ shadow: v || undefined }, "shadow")}
        />
        <details className="more-style">
          <summary>Plus de réglages : marges, taille, bordure</summary>
          <SpacingInput label="Marge intérieure" value={style.padding} refs={sRefs} onChange={(v) => setStyle({ padding: v }, "padding")} />
          <SpacingInput label="Marge extérieure" value={style.margin} refs={sRefs} onChange={(v) => setStyle({ margin: v }, "margin")} />
          <SizeInput label="Largeur" value={style.width} refs={sRefs} allowFillHug onChange={(v) => setStyle({ width: v }, "width")} />
          <SizeInput label="Hauteur" value={style.height} refs={sRefs} allowFillHug onChange={(v) => setStyle({ height: v }, "height")} />
          <NumberInput label="Part de l'espace libre" value={style.flex} min={0} onChange={(v) => setStyle({ flex: v }, "flex")} />
          <NumberInput label="Bordure (épaisseur)" value={style.borderWidth} min={0} onChange={(v) => setStyle({ borderWidth: v }, "borderWidth")} />
          {style.borderWidth !== undefined ? <ColorInput label="Couleur de bordure" value={style.borderColor} refs={cRefs} resolve={resolve} onChange={(v) => setStyle({ borderColor: v }, "borderColor")} /> : null}
          <NumberInput label="Opacité (0 à 1)" value={style.opacity} min={0} max={1} step={0.05} onChange={(v) => setStyle({ opacity: v === undefined ? undefined : Math.min(1, Math.max(0, v)) }, "opacity")} />
        </details>
      </section>

      <details className="for-devs">
        <summary>Pour les développeurs</summary>
        <CommitInput
          label="Identifiant"
          value={el.id}
          hint="Unique dans l'écran. Claude Code s'en sert pour parler de l'élément."
          onCommit={(v) => {
            const next = renameElement(root, el.id, v);
            if (!next) return false;
            commit(next, undefined, v);
            return true;
          }}
        />
        <TextInput label="Rôle (intention)" value={el.role ?? ""} placeholder="ex. bouton principal, carte produit" hint="Dit à Claude Code à quoi sert l'élément." onChange={(v) => set({ role: v || undefined }, "role")} />
      </details>
    </div>
  );
}

type Spacing = Style["padding"];

function SpacingInput({ label, value, refs, onChange }: { label: string; value: Spacing; refs: string[]; onChange: (v: Spacing) => void }) {
  const isObj = typeof value === "object" && value !== null;
  const sides = isObj && ["top", "right", "bottom", "left"].some((k) => k in value);
  const mode = !isObj ? "all" : sides ? "sides" : "axes";
  const obj = (isObj ? value : {}) as Record<string, string | number | undefined>;
  const setPart = (k: string, v: string | number | undefined) => {
    const next = { ...obj, [k]: v };
    for (const key of Object.keys(next)) if (next[key] === undefined) delete next[key];
    onChange(Object.keys(next).length ? (next as Spacing) : undefined);
  };
  return (
    <div className="spacing">
      <div className="spacing-head">
        <span className="field-label">{label}</span>
        <select
          aria-label={`${label} : mode`}
          value={mode}
          onChange={(e) => {
            const m = e.target.value;
            const base = !isObj ? value : obj.x ?? obj.y ?? obj.top;
            if (m === "all") onChange(base);
            else if (m === "axes") onChange(base === undefined ? undefined : { x: base, y: base });
            else onChange(base === undefined ? undefined : { top: base, right: base, bottom: base, left: base });
          }}
        >
          <option value="all">partout</option>
          <option value="axes">horizontal / vertical</option>
          <option value="sides">par côté</option>
        </select>
      </div>
      {mode === "all" ? <SizeInput label="Valeur" value={value as string | number | undefined} refs={refs} onChange={(v) => onChange(v)} /> : null}
      {mode === "axes" ? (
        <>
          <SizeInput label="Horizontal" value={obj.x} refs={refs} onChange={(v) => setPart("x", v)} />
          <SizeInput label="Vertical" value={obj.y} refs={refs} onChange={(v) => setPart("y", v)} />
        </>
      ) : null}
      {mode === "sides"
        ? (["top", "right", "bottom", "left"] as const).map((k) => (
            <SizeInput key={k} label={{ top: "Haut", right: "Droite", bottom: "Bas", left: "Gauche" }[k]} value={obj[k]} refs={refs} onChange={(v) => setPart(k, v)} />
          ))
        : null}
    </div>
  );
}

/** La photo d'une image : la voir, la changer, régler sa hauteur. */
function OwnPhoto({ src, height, onChoose, onClear, onHeight }: { src?: string; height: unknown; onChoose?: () => void; onClear: () => void; onHeight: (v: number) => void }) {
  const url = usePhotoUrl(src);
  const name = photoName(src);
  return (
    <div className="own-photo">
      <div className="own-photo-head">
        {url ? <img src={url} alt="" /> : null}
        <span>
          <span className="field-label">Photo</span>
          <span className="muted small">{name ? (url ? name : `${name} n'est plus dans le dossier.`) : "Aucune : un dessin la remplace."}</span>
        </span>
      </div>
      <div className="own-photo-actions">
        {onChoose ? (
          <button type="button" className={name ? undefined : "primary"} onClick={onChoose}>
            {name ? "Changer la photo" : "Choisir une photo"}
          </button>
        ) : null}
        {name ? (
          <button type="button" onClick={onClear}>
            Enlever
          </button>
        ) : null}
      </div>
      {typeof height === "number" ? (
        <label className="field">
          <span className="field-label">Hauteur : {height}</span>
          <input type="range" min={40} max={600} step={4} value={height} onChange={(e) => onHeight(Number(e.target.value))} />
        </label>
      ) : null}
    </div>
  );
}

function Specific({ el, root, tokens, theme, set, setStyle, commit, onPhoto }: { el: Element; root: Element; tokens: Tokens; theme: Theme; set: (p: Patch, field: string) => void; setStyle: (p: Patch, field: string) => void; commit: InspectorProps["commit"]; onPhoto?: (id: string) => void }) {
  const sRefs = sizeRefs(tokens);
  if (isContainer(el)) {
    return (
      <>
        <Select<ContainerType>
          label="Disposition"
          value={el.type}
          options={CONTAINER_TYPES.map((t) => ({ value: t, label: TYPE_NAMES[t] }))}
          onChange={(v) => v && commit(updateElementType(root, el.id, v))}
        />
        <SizeInput label="Espace entre les éléments" value={el.gap} refs={sRefs} onChange={(v) => set({ gap: v }, "gap")} />
        <Select
          label="Alignement"
          value={el.align ?? ""}
          options={[
            { value: "", label: "—" },
            { value: "start", label: "début" },
            { value: "center", label: "centre" },
            { value: "end", label: "fin" },
            { value: "stretch", label: "étiré" },
          ]}
          onChange={(v) => set({ align: v || undefined }, "align")}
        />
        <Select
          label="Répartition"
          value={el.justify ?? ""}
          options={[
            { value: "", label: "—" },
            { value: "start", label: "début" },
            { value: "center", label: "centre" },
            { value: "end", label: "fin" },
            { value: "between", label: "espacé entre" },
            { value: "around", label: "espacé autour" },
          ]}
          onChange={(v) => set({ justify: v || undefined }, "justify")}
        />
        <Checkbox label="Défilement" checked={el.scroll ?? false} onChange={(v) => set({ scroll: v || undefined }, "scroll")} />
      </>
    );
  }
  switch (el.type) {
    case "text":
      return (
        <>
          <TextInput label="Texte" multiline value={el.content} onChange={(v) => set({ content: v }, "content")} />
          <Choices
            label="Style du texte"
            value={el.variant}
            options={fontRefs(tokens).map((r) => {
              const font = tokens.font.variants[r.replace(/^font\./, "")];
              return { value: r, label: tokenName(r), picture: <b style={{ fontSize: Math.min(24, Math.max(12, (font?.size ?? 16) * 0.85)), fontWeight: font?.weight }}>Aa</b> };
            })}
            onChange={(v) => set({ variant: v }, "variant")}
          />
        </>
      );
    case "button":
      return (
        <>
          <TextInput label="Libellé" value={el.label} onChange={(v) => set({ label: v }, "label")} />
          <Select
            label="Allure du bouton"
            value={el.variant ?? ""}
            options={[
              { value: "", label: "— (principal)" },
              { value: "primary", label: "principal" },
              { value: "secondary", label: "secondaire" },
              { value: "ghost", label: "texte seul" },
            ]}
            onChange={(v) => set({ variant: v || undefined }, "variant")}
          />
          <IconNameInput label="Icône" value={el.icon ?? ""} optional onChange={(v) => set({ icon: v || undefined }, "icon")} />
        </>
      );
    case "input":
      return (
        <>
          <TextInput label="Étiquette" value={el.label ?? ""} onChange={(v) => set({ label: v || undefined }, "label")} />
          <TextInput label="Texte indicatif" value={el.placeholder ?? ""} onChange={(v) => set({ placeholder: v || undefined }, "placeholder")} />
          <Select
            label="Sorte de champ"
            value={el.kind ?? ""}
            options={[
              { value: "", label: "—" },
              { value: "text", label: "texte" },
              { value: "email", label: "e-mail" },
              { value: "password", label: "mot de passe" },
              { value: "number", label: "nombre" },
              { value: "search", label: "recherche" },
            ]}
            onChange={(v) => set({ kind: v || undefined }, "kind")}
          />
        </>
      );
    case "image":
      return (
        <>
          <TextInput label="Description" value={el.alt} hint="Obligatoire : lue par les lecteurs d'écran." onChange={(v) => set({ alt: v }, "alt")} />
          <OwnPhoto src={el.src} height={el.style?.height} onHeight={(v) => setStyle({ height: v }, "height")} onChoose={onPhoto && (() => onPhoto(el.id))} onClear={() => set({ src: undefined }, "src")} />
          {photoName(el.src) ? null : <TextInput label="Ou l'adresse d'une image (facultatif)" value={el.src ?? ""} hint="Commence par https:// ; l'application la chargera, l'éditeur ne la montre pas." onChange={(v) => set({ src: v || undefined }, "src")} />}
          <Select
            label="Cadrage"
            value={el.fit ?? ""}
            options={[
              { value: "", label: "—" },
              { value: "cover", label: "remplir" },
              { value: "contain", label: "tout montrer" },
            ]}
            onChange={(v) => set({ fit: v || undefined }, "fit")}
          />
        </>
      );
    case "icon":
      return (
        <>
          <IconNameInput label="Nom de l'icône" value={el.name} onChange={(v) => v && set({ name: v }, "name")} />
          <SizeInput label="Taille" value={el.size} refs={sRefs} onChange={(v) => set({ size: v }, "size")} />
        </>
      );
    case "header":
      return (
        <>
          <TextInput label="Titre" value={el.title} onChange={(v) => set({ title: v }, "title")} />
          <Checkbox label="Bouton retour" checked={el.back ?? false} onChange={(v) => set({ back: v || undefined }, "back")} />
          <TextInput
            label="Actions (noms d'icônes, séparés par des virgules)"
            value={(el.actions ?? []).map(iconOf).join(", ")}
            onChange={(v) => {
              const list = v.split(",").map((s) => s.trim()).filter(Boolean);
              // Une icône gardée garde son lien.
              const next = list.map((n) => (el.actions ?? []).find((a) => iconOf(a) === n) ?? n);
              set({ actions: next.length ? next : undefined }, "actions");
            }}
          />
        </>
      );
    case "tabbar":
      return <TabsEditor el={el} set={set} />;
    case "drawing":
      return <DrawingEditor el={el} set={set} tokens={tokens} theme={theme} />;
    case "scene":
      return <SceneEditor el={el} set={set} tokens={tokens} theme={theme} />;
    case "chart":
      return <ChartEditor el={el} set={set} tokens={tokens} theme={theme} />;
    case "table":
      return <TableEditor el={el} set={set} />;
    case "diagram":
      return <DiagramEditor el={el} set={set} tokens={tokens} theme={theme} />;
  }
}

function updateElementType(root: Element, id: string, type: ContainerType): Element {
  return updateElementRaw(root, id, { type });
}

/** Comme updateElement, mais autorise le changement de type (conteneurs seulement). */
function updateElementRaw(root: Element, id: string, patch: { type: ContainerType }): Element {
  const swap = (el: Element): Element => {
    if (el.id === id && isContainer(el)) {
      const next = { ...el, type: patch.type };
      // Une colonne ou une liste ne se touche pas : le format y refuse un lien.
      if (!hasAction(patch.type)) delete next.action;
      return next;
    }
    if (isContainer(el)) return { ...el, children: el.children.map(swap) };
    return el;
  };
  return swap(root);
}

function IconNameInput({ label, value, onChange, optional }: { label: string; value: string; onChange: (v: string) => void; optional?: boolean }) {
  const listId = `icons-${label.replace(/\W/g, "")}`;
  return (
    <>
      <TextInput label={label} list={listId} value={value} placeholder={optional ? "aucune" : "ex. heart"} hint="Nom libre ; Claude Code le traduit vers les icônes du projet." onChange={onChange} />
      <datalist id={listId}>
        {ICON_NAMES.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
    </>
  );
}

function TabsEditor({ el, set }: { el: Extract<Element, { type: "tabbar" }>; set: (p: Patch, field: string) => void }) {
  const tabs = el.tabs;
  const update = (i: number, k: "label" | "icon", v: string) => set({ tabs: tabs.map((t, j) => (j === i ? { ...t, [k]: v } : t)) }, `tabs.${i}.${k}`);
  return (
    <div className="tabs-editor">
      {tabs.map((t, i) => (
        <div key={i} className="tab-row">
          <input aria-label={`Onglet ${i + 1} : libellé`} value={t.label} onChange={(e) => update(i, "label", e.target.value)} />
          <input aria-label={`Onglet ${i + 1} : icône`} value={t.icon} onChange={(e) => update(i, "icon", e.target.value)} />
          <button
            type="button"
            className="icon-btn"
            disabled={tabs.length <= 2}
            title="Retirer l'onglet (2 au minimum)"
            onClick={() => {
              const next = tabs.filter((_, j) => j !== i);
              const active = el.active !== undefined && el.active >= next.length ? next.length - 1 : el.active;
              set({ tabs: next, active }, "tabs");
            }}
          >
            ✕
          </button>
        </div>
      ))}
      <button type="button" disabled={tabs.length >= 6} onClick={() => set({ tabs: [...tabs, { label: "Onglet", icon: "star" }] }, "tabs")}>
        + Onglet (6 au maximum)
      </button>
      <Select
        label="Onglet actif"
        value={String(el.active ?? 0)}
        options={tabs.map((t, i) => ({ value: String(i), label: `${i + 1}. ${t.label}` }))}
        onChange={(v) => set({ active: Number(v) }, "active")}
      />
    </div>
  );
}

/** Valeur du menu ; ne peut pas être un id d'écran. */
const BACK = "<back>";

/** Au toucher : ouvrir un écran ou revenir (étape 10). Une barre d'onglets relie chaque onglet. */
function LinkSection({ el, screens, set }: { el: Element; screens: LinkTarget[]; set: (p: Patch, field: string) => void }) {
  const targets = screens.map((s) => ({ value: s.id, label: s.name }));
  if (el.type === "tabbar") {
    return (
      <section>
        <h4>Au toucher</h4>
        {el.tabs.map((t, i) => (
          <Select
            key={i}
            label={`Onglet « ${t.label} » : ouvrir`}
            value={t.action?.navigate ?? ""}
            options={[{ value: "", label: "— (rien)" }, ...targets]}
            onChange={(v) =>
              set(
                {
                  tabs: el.tabs.map(({ action, ...rest }, j) => {
                    const next = j === i ? (v ? { navigate: v } : undefined) : action;
                    return next ? { ...rest, action: next } : rest;
                  }),
                },
                `tabs.${i}.action`,
              )
            }
          />
        ))}
      </section>
    );
  }
  if (el.type === "header") {
    if (!el.actions?.length) return null;
    const actions = el.actions;
    return (
      <section>
        <h4>Au toucher</h4>
        {actions.map((a, i) => {
          const action = typeof a === "string" ? undefined : a.action;
          return (
            <Select
              key={i}
              label={`Icône « ${iconOf(a)} » : ouvrir`}
              value={action?.back ? BACK : (action?.navigate ?? "")}
              options={[{ value: "", label: "— (rien)" }, { value: BACK, label: "← écran précédent" }, ...targets]}
              onChange={(v) => {
                const icon = iconOf(a);
                const next: HeaderAction = v === BACK ? { icon, action: { back: true } } : v ? { icon, action: { ...(action?.transition ? { transition: action.transition } : {}), navigate: v } } : icon;
                set({ actions: actions.map((x, j) => (j === i ? next : x)) }, `actions.${i}.action`);
              }}
            />
          );
        })}
      </section>
    );
  }
  if (!hasAction(el.type)) return null;
  const a = actionOf(el);
  return (
    <section>
      <h4>Au toucher</h4>
      <Select
        label="Ouvrir l'écran"
        value={a?.back ? BACK : (a?.navigate ?? "")}
        options={[{ value: "", label: "— (rien)" }, { value: BACK, label: "← écran précédent" }, ...targets]}
        onChange={(v) => set({ action: v === BACK ? { back: true } : v ? { ...(a?.transition ? { transition: a.transition } : {}), navigate: v } : undefined }, "action")}
      />
      {a?.navigate ? (
        <Select<Transition>
          label="Transition"
          value={a.transition ?? "push"}
          options={TRANSITIONS}
          onChange={(v) => v && set({ action: { navigate: a.navigate, ...(v === "push" ? {} : { transition: v }) } }, "action.transition")}
        />
      ) : null}
      {a ? <p className="muted small">Essayez-le dans l'onglet Parcours.</p> : null}
    </section>
  );
}

type MotionValue = NonNullable<Element["motion"]> & { press?: { effect: "pressScale"; timing: string }; stagger?: number; loop?: { effect: LoopEffect; timing: string } };

/** Animations de l'élément : apparition, toucher (ce qu'on touche), cascade (conteneurs). */
function MotionSection({ el, tokens, set, onAddMotion }: { el: Element; tokens: Tokens; set: (p: Patch, field: string) => void; onAddMotion?: () => void }) {
  const refs = motionRefs(tokens);
  const fields = motionFields(el.type);
  const m = (el.motion ?? {}) as MotionValue;
  const write = (next: MotionValue, field: string) => {
    const clean: Record<string, unknown> = { ...next };
    if (next.enter && next.enter.delay === undefined) clean.enter = { effect: next.enter.effect, timing: next.enter.timing };
    for (const k of Object.keys(clean)) if (clean[k] === undefined) delete clean[k];
    set({ motion: Object.keys(clean).length ? clean : undefined }, `motion.${field}`);
  };
  const defaultRef = refs.includes("motion.normal") ? "motion.normal" : refs[0];
  const fastRef = refs.includes("motion.fast") ? "motion.fast" : refs[0];
  if (refs.length === 0) {
    return (
      <section className="motion-section">
        <h4>Animation</h4>
        {el.motion ? <p className="muted">Ce design n'a pas de rythme d'animation : les animations de l'élément ne peuvent pas être lues.</p> : null}
        <p className="muted">Ajoutez des rythmes (durée et courbe) pour animer les éléments.</p>
        {onAddMotion ? (
          <button type="button" onClick={onAddMotion}>
            Ajouter les rythmes par défaut
          </button>
        ) : null}
      </section>
    );
  }
  const timingOptions = refs.map((r) => ({ value: r, label: r }));
  return (
    <section className="motion-section">
      <h4>Animation</h4>
      <Select<EnterEffect>
        label="Apparition"
        value={m.enter?.effect ?? ""}
        options={[{ value: "", label: "aucune" }, ...enterEffects(el.type)]}
        onChange={(v) => write({ ...m, enter: v ? { effect: v, timing: m.enter?.timing ?? defaultRef, delay: m.enter?.delay } : undefined }, "enter")}
      />
      {m.enter ? (
        <>
          <Select label="Rythme de l'apparition" value={m.enter.timing} options={timingOptions} onChange={(v) => v && m.enter && write({ ...m, enter: { ...m.enter, timing: v } }, "enter.timing")} />
          <NumberInput
            label="Délai avant l'apparition (ms)"
            value={m.enter.delay}
            min={0}
            max={MAX_MOTION_MS}
            step={50}
            onChange={(v) => m.enter && write({ ...m, enter: { ...m.enter, delay: v === undefined ? undefined : Math.round(Math.min(MAX_MOTION_MS, Math.max(0, v))) } }, "enter.delay")}
          />
        </>
      ) : null}
      {fields.includes("press") ? (
        <>
          <Checkbox
            label="Rétrécit un peu au toucher"
            checked={m.press !== undefined}
            onChange={(on) => write({ ...m, press: on ? { effect: "pressScale", timing: m.press?.timing ?? fastRef } : undefined }, "press")}
          />
          {m.press ? <Select label="Rythme du toucher" value={m.press.timing} options={timingOptions} onChange={(v) => v && m.press && write({ ...m, press: { ...m.press, timing: v } }, "press.timing")} /> : null}
        </>
      ) : null}
      {fields.includes("stagger") ? (
        <NumberInput
          label="Enfants en cascade : écart (ms)"
          value={m.stagger}
          min={0}
          max={MAX_STAGGER_MS}
          step={10}
          onChange={(v) => write({ ...m, stagger: v === undefined ? undefined : Math.round(Math.min(MAX_STAGGER_MS, Math.max(0, v))) }, "stagger")}
        />
      ) : null}
      {fields.includes("loop") ? (
        <>
          <Select<LoopEffect>
            label="Sans arrêt"
            value={m.loop?.effect ?? ""}
            options={[{ value: "", label: "aucune" }, ...LOOP_EFFECTS]}
            onChange={(v) => write({ ...m, loop: v ? { effect: v, timing: m.loop?.timing ?? (refs.includes("motion.pulse") ? "motion.pulse" : refs.includes("motion.slow") ? "motion.slow" : refs[0]) } : undefined }, "loop")}
          />
          {m.loop ? <Select label="Rythme de la boucle" value={m.loop.timing} options={timingOptions} onChange={(v) => v && m.loop && write({ ...m, loop: { ...m.loop, timing: v } }, "loop.timing")} /> : null}
        </>
      ) : null}
    </section>
  );
}
