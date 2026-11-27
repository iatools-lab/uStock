import { X } from "lucide-react";
import {
  operationalToday,
  periodFilter,
} from "../domain/operational-filters.js";
import "../styles/workspace-refinement.css";
export default function OperationalFilters({
  open,
  onClose,
  filters,
  onChange,
  onReset,
  role,
  data,
  stock = false,
  shipments = false,
  sender = false,
}) {
  if (!open) return null;
  const catalogue = data?.catalogue || {},
    today = operationalToday();
  const choices = (field, label, rows) => (
    <label key={field}>
      {label}
      <select
        aria-label={label}
        value={filters[field] || ""}
        onChange={(e) => onChange({ [field]: e.target.value })}
      >
        <option value="">Tous</option>
        {rows.map((r) => (
          <option key={r.id || r.value} value={r.id || r.value}>
            {r.name || r.label}
          </option>
        ))}
      </select>
    </label>
  );
  const products = catalogue.products || [];
  const recipientChoices = (catalogue.recipients || data?.recipients || [])
    .filter((r) => !filters.recipientType || r.type === filters.recipientType)
    .map((r) => ({ id: `${r.type}:${r.id}`, name: r.name }));
  return (
    <section
      id="live-filters"
      hidden={!open}
      className={`panel workspace-filters ${role==='am'?'workspace-filters--am':''}`}
      aria-label="Filtres du profil"
    >
      <div className="workspace-filter-heading">
        <strong>Affiner la sélection</strong>
        <div>
          <button className="link-button" onClick={onReset}>
            Réinitialiser
          </button>
          <button
            className="secondary-button"
            aria-label="Fermer les filtres"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>
      </div>
      <div className="workspace-filter-grid">
        <label>
          Période
          <select
            aria-label="Période"
            value={filters.startDate===today&&filters.endDate===today?'today':filters.startDate===today.slice(0,7)+'-01'&&filters.endDate===today?'month':!filters.startDate&&!filters.endDate?'all':'custom'}
            onChange={(e) => onChange(periodFilter(e.target.value, today))}
          >
            <option value="custom" disabled>
              Dates personnalisées
            </option>
            {[
              [
                "all",
                role === "am" && stock
                  ? "90 derniers jours"
                  : "Toutes les périodes",
              ],
              ["today", "Aujourd’hui"],
              ["month", "Ce mois"],
              ["quarter", "Ce trimestre"],
              ["semester", "Ce semestre"],
              ["year", "Cette année"],
            ].map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Du
          <input
            aria-label="Début de période"
            type="date"
            max={filters.endDate || today}
            value={filters.startDate || ""}
            onChange={(e) => onChange({ startDate: e.target.value })}
          />
        </label>
        <label>
          Au
          <input
            aria-label="Fin de période"
            type="date"
            min={filters.startDate || undefined}
            max={today}
            value={filters.endDate || ""}
            onChange={(e) => onChange({ endDate: e.target.value })}
          />
        </label>
        {choices("product", "Produit", products)}
        {role==='am'&&stock&&choices('dileId','DILE de mon réseau',catalogue.diles||[])}
        {role !== "am" &&
          !shipments &&
          choices("amId", "Area manager", catalogue.areaManagers || [])}
        {(role === "supply" || sender) &&
          choices("warehouseId", "Entrepôt", catalogue.warehouses || [])}
        {role === "am" &&
          stock &&
          choices("shopId", "Boutique / point relais", [
            ...new Map([
              ...(data?.stockSnapshot?.options?.shops || []).map((r) => [
                r.value,
                r,
              ]),
              ...(catalogue.shopEstimates || []).map((r) => [
                r.shopId,
                { id: r.shopId, name: r.shopName },
              ]),
            ]).values(),
          ])}
        {role === "am" &&
          stock &&
          choices("holderId", "Détenteur", [
            ...new Map(
              (data?.holders || []).map((r) => [
                r.key,
                { id: r.key, name: r.label },
              ]),
            ).values(),
          ])}
        {sender && (
          <>
            <label>
              Type de destinataire
              <select
                aria-label="Type de destinataire à filtrer"
                value={filters.recipientType || ""}
                onChange={(e) =>
                  onChange({ recipientType: e.target.value, recipientId: "" })
                }
              >
                <option value="">Tous</option>
                <option value="am">Area manager</option>
                <option value="dile">DILE</option>
                <option value="shop">Boutique</option>
              </select>
            </label>
            {choices("recipientId", "Destinataire", recipientChoices)}
          </>
        )}
      </div>
      <small className="decision-note">
        {shipments
          ? "Date d’expédition"
          : stock
            ? "Période d’analyse du stock et des ventes"
            : "Date de création des demandes"}
      </small>
    </section>
  );
}
