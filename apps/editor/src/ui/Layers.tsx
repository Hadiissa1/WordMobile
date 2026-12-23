/** Arbre des calques de l'écran : sélection et réorganisation. */
import { isContainer, type Element } from "../model/types";
import { UiIcon } from "./Brand";
import { typeName } from "./Inspector";
import { openNotes } from "../model/notes";
import { screenLinks } from "../model/links";
import type { DragHandlers } from "./dnd";

export interface LayerActions {
  select: (id: string) => void;
  move: (id: string, delta: -1 | 1) => void;
  indent: (id: string) => void;
  outdent: (id: string) => void;
  duplicate: (id: string) => void;
  remove: (id: string) => void;
}

export function Layers({ root, selected, flagged, actions, dnd }: { root: Element; selected: string | null; flagged: ReadonlySet<string>; actions: LayerActions; dnd?: DragHandlers }) {
  return (
    <div className="layers">
      <ul role="tree" aria-label="Calques">
        <Node el={root} depth={0} isRoot selected={selected} flagged={flagged} actions={actions} dnd={dnd} />
      </ul>
      {selected && selected !== root.id ? (
        <div className="layer-actions" role="toolbar" aria-label="Actions sur le calque">
          <button type="button" title="Monter (Alt+↑)" onClick={() => actions.move(selected, -1)}>↑</button>
          <button type="button" title="Descendre (Alt+↓)" onClick={() => actions.move(selected, 1)}>↓</button>
          <button type="button" title="Ranger dans le conteneur au-dessus" onClick={() => actions.indent(selected)}>→</button>
          <button type="button" title="Sortir du conteneur" onClick={() => actions.outdent(selected)}>←</button>
          <button type="button" title="Dupliquer (Ctrl+D)" onClick={() => actions.duplicate(selected)}>Dupliquer</button>
          <button type="button" className="danger" title="Supprimer (Suppr)" onClick={() => actions.remove(selected)}>Supprimer</button>
        </div>
      ) : null}
    </div>
  );
}

function label(el: Element): string {
  switch (el.type) {
    case "text":
      return el.content;
    case "button":
      return el.label;
    case "header":
      return el.title;
    case "input":
      return el.label ?? el.placeholder ?? "";
    case "image":
    case "drawing":
    case "scene":
    case "chart":
    case "diagram":
      return el.alt;
    case "icon":
      return el.name;
    case "table":
      return el.columns.join(" · ");
    default:
      return el.role ?? "";
  }
}

function Node({ el, depth, isRoot, selected, flagged, actions, dnd }: { el: Element; depth: number; isRoot?: boolean; selected: string | null; flagged: ReadonlySet<string>; actions: LayerActions; dnd?: DragHandlers }) {
  const sub = label(el);
  const notes = openNotes(el).length;
  const links = screenLinks(isContainer(el) ? { ...el, children: [] } : el).length;
  const drop = dnd?.indicator?.id === el.id ? ` drop-${dnd.indicator.zone}` : "";
  return (
    <li role="treeitem" aria-selected={selected === el.id} aria-expanded={isContainer(el) ? true : undefined}>
      <button
        type="button"
        className={`layer${selected === el.id ? " selected" : ""}${flagged.has(el.id) ? " flagged" : ""}${drop}`}
        draggable={Boolean(dnd) && !isRoot}
        onDragStart={(e) => dnd?.startMove(el.id, e)}
        onDragOver={(e) => dnd?.over(el.id, isContainer(el), isRoot ? null : "column", e)}
        onDrop={(e) => dnd?.drop(e)}
        onDragEnd={() => dnd?.end()}
        style={{ paddingLeft: 8 + depth * 14 }}
        onClick={() => actions.select(el.id)}
        data-layer={el.id}
      >
        <span className="layer-type" title={typeName(el.type)}>
          <UiIcon name={el.type} size={16} />
        </span>
        <span className="layer-id">{isRoot ? `${el.id} (racine)` : el.id}</span>
        {sub ? <span className="layer-sub">{sub}</span> : null}
        {links ? <span className="layer-link" title={`${links} lien${links > 1 ? "s" : ""}`}>↗</span> : null}
        {notes ? <span className="layer-notes" title={`${notes} note${notes > 1 ? "s" : ""} à faire`}>{notes}</span> : null}
      </button>
      {isContainer(el) && el.children.length ? (
        <ul role="group">
          {el.children.map((c) => (
            <Node key={c.id} el={c} depth={depth + 1} selected={selected} flagged={flagged} actions={actions} dnd={dnd} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}
