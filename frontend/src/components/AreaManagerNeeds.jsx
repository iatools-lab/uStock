import { ExcelButton } from "./ExcelTable.jsx";
const qty = (n) => Number(n || 0).toLocaleString("fr-FR");
export default function AreaManagerNeeds({ data, search, saving, onPropose }) {
  const rows = (data.catalogue.shopEstimates || [])
    .filter(
      (r) =>
        r.estimatedNeed > 0 &&
        `${r.shopName} ${r.productName}`
          .toLocaleLowerCase("fr")
          .includes(search.toLocaleLowerCase("fr")),
    )
    .sort(
      (a, b) =>
        b.estimatedNeed - a.estimatedNeed ||
        a.shopName.localeCompare(b.shopName, "fr"),
    );
  return (
    <section className="panel supply-request-table-panel">
      <div className="supply-module-heading">
        <h2>Besoins par boutique et point relais</h2>
        <ExcelButton
          title="Besoins des boutiques de mon réseau"
          headers={[
            "Boutique / point relais",
            "Kit",
            "En stock",
            "Besoin estimé",
          ]}
          rows={rows.map((r) => [
            r.shopName,
            r.productName,
            r.stock,
            r.estimatedNeed,
          ])}
        />
      </div>
      <p className="supply-estimation-note">
        Besoins positifs de votre réseau, estimés sur{" "}
        {data.catalogue.estimation?.observationDays || 90} jours de ventes, avec
        14 jours de sécurité.
      </p>
      <div className="supply-table-scroll">
        <table className="supply-table">
          <thead>
            <tr>
              {[
                "Boutique / point relais",
                "Kit",
                "En stock",
                "Besoin estimé",
                "Actions",
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.shopId}:${r.productId}`}>
                <td>{r.shopName}</td>
                <td>{r.productName}</td>
                <td>{qty(r.stock)}</td>
                <td>{qty(r.estimatedNeed)}</td>
                <td>
                  <button
                    className="secondary-button"
                    disabled={saving}
                    onClick={() =>
                      onPropose(r.productId, Math.min(100000, r.estimatedNeed))
                    }
                  >
                    Proposer
                  </button>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={5} className="supply-empty">
                  Aucun besoin positif identifié pour les boutiques de votre
                  réseau.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
