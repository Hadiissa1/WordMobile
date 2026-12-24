/** Onglet Projet : la base de données et l'hébergement de l'application. */
import { DATABASES, databaseOf, HOSTINGS, hostingOf, needsOnlineDatabase, type Services } from "../model/services";

export function ServicesField({ services, onChange }: { services: Services | undefined; onChange: (services: Services | undefined) => void }) {
  return (
    <div className="project-panel">
      <label className="field">
        <span className="field-label">Base de données</span>
        <select value={services?.database ?? ""} onChange={(e) => onChange(e.target.value ? { hosting: services?.hosting ?? "vercel", database: e.target.value as Services["database"] } : undefined)}>
          <option value="">Aucune : l'application marche seule</option>
          {DATABASES.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <span className="field-hint">{services ? databaseOf(services.database).hint : "Choisissez-en une pour recevoir aussi le serveur de l'application : articles, commandes, tables et mise en ligne."}</span>
      </label>
      {services ? (
        <label className="field">
          <span className="field-label">Hébergement du serveur</span>
          <select value={services.hosting} onChange={(e) => onChange({ ...services, hosting: e.target.value as Services["hosting"] })}>
            {HOSTINGS.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </select>
          <span className="field-hint">
            {hostingOf(services.hosting).hint} {needsOnlineDatabase(services) ? "La base doit être joignable par Internet. " : ""}
            Le serveur est dans le dossier server/ du code, avec les étapes dans son README.
          </span>
        </label>
      ) : null}
    </div>
  );
}
