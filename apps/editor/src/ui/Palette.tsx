/** Palette d'éléments : par catégories, avec recherche par description. */
import { useMemo, useState } from "react";
import { UiIcon, type UiIconName } from "./Brand";
import type { DragHandlers } from "./dnd";
import { CATALOG, CATEGORIES, searchCatalog, type CatalogEntry } from "../model/catalog";

const ICONS: Record<string, UiIconName> = { avatar: "image", "object-3d": "scene", "org-chart": "diagram", chip: "button", search: "input", "list-item": "row", banner: "card", "empty-state": "card", "sign-in": "input", "product-card": "card" };
const PLAIN = new Set<string>(["column", "row", "card", "list", "image", "icon", "drawing", "scene", "table", "diagram", "header", "tabbar"]);

function iconOf({ key, category }: CatalogEntry): UiIconName {
  if (PLAIN.has(key)) return key as UiIconName;
  if (key.startsWith("chart-")) return "chart";
  return ICONS[key] ?? (category === "text" ? "text" : category === "inputs" ? "input" : "button");
}

export function Palette({ onAdd, dnd }: { onAdd: (entry: CatalogEntry) => void; dnd?: DragHandlers }) {
  const [q, setQ] = useState("");
  const results = useMemo(() => searchCatalog(q), [q]);
  const searching = q.trim().length >= 2;
  return (
    <div className="palette">
      <input type="search" className="palette-search" placeholder="Rechercher : « le menu du bas »…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher un élément" />
      {searching ? null : <h3 className="palette-count">{CATALOG.length} composants</h3>}
      {searching ? (
        results.length ? (
          <ul className="palette-list">
            {results.map((e) => (
              <Item key={e.key} e={e} onAdd={onAdd} dnd={dnd} />
            ))}
          </ul>
        ) : (
          <p className="muted">Aucun élément ne correspond. Essayez d'autres mots.</p>
        )
      ) : (
        CATEGORIES.map((c) => (
          <div key={c.id} className="palette-group">
            <h4>{c.name}</h4>
            <ul className="palette-list">
              {CATALOG.filter((e) => e.category === c.id).map((e) => (
                <Item key={e.key} e={e} onAdd={onAdd} dnd={dnd} />
              ))}
            </ul>
          </div>
        ))
      )}
      <p className="palette-tip">Glissez un élément sur le téléphone ou dans les calques. Un simple clic l'ajoute à la place « + ici » choisie sur le téléphone, sinon dans le conteneur sélectionné ou juste après l'élément sélectionné.</p>
    </div>
  );
}

function Item({ e, onAdd, dnd }: { e: CatalogEntry; onAdd: (entry: CatalogEntry) => void; dnd?: DragHandlers }) {
  return (
    <li>
      <button type="button" className="palette-item" onClick={() => onAdd(e)} data-palette={e.key} title={e.term} draggable={Boolean(dnd)} onDragStart={(ev) => dnd?.startNew(e.key, ev)} onDragEnd={() => dnd?.end()}>
        <span className="palette-icon">
          <UiIcon name={iconOf(e)} />
        </span>
        <span>{e.name}</span>
      </button>
    </li>
  );
}
