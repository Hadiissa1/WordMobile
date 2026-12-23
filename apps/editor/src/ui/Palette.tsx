/** Palette d'éléments : par catégories, avec recherche par description. */
import { useMemo, useState } from "react";
import type { DragHandlers } from "./dnd";
import { CATALOG, CATEGORIES, searchCatalog, type CatalogEntry } from "../model/catalog";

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
      <button type="button" className="palette-item" onClick={() => onAdd(e)} data-palette={e.key} draggable={Boolean(dnd)} onDragStart={(ev) => dnd?.startNew(e.key, ev)} onDragEnd={() => dnd?.end()}>
        <span>{e.name}</span>
        <span className="term">{e.term}</span>
      </button>
    </li>
  );
}
