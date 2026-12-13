/** Palette d'éléments : par catégories, avec recherche par description. */
import { useMemo, useState } from "react";
import { CATALOG, CATEGORIES, searchCatalog, type CatalogEntry } from "../model/catalog";

export function Palette({ onAdd }: { onAdd: (entry: CatalogEntry) => void }) {
  const [q, setQ] = useState("");
  const results = useMemo(() => searchCatalog(q), [q]);
  const searching = q.trim().length >= 2;
  return (
    <div className="palette">
      <input type="search" className="palette-search" placeholder="Décrire l'élément : « le menu du bas »…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher un élément" />
      {searching ? (
        results.length ? (
          <ul className="palette-list">
            {results.map((e) => (
              <Item key={e.key} e={e} onAdd={onAdd} />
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
                <Item key={e.key} e={e} onAdd={onAdd} />
              ))}
            </ul>
          </div>
        ))
      )}
      <p className="palette-tip">Un clic ajoute l'élément dans le conteneur sélectionné, ou juste après l'élément sélectionné.</p>
    </div>
  );
}

function Item({ e, onAdd }: { e: CatalogEntry; onAdd: (entry: CatalogEntry) => void }) {
  return (
    <li>
      <button type="button" className="palette-item" onClick={() => onAdd(e)} data-palette={e.key}>
        <span>{e.name}</span>
        <span className="term">{e.term}</span>
      </button>
    </li>
  );
}
