import NavbarSearch from "../components/NavbarSearch.jsx";
import { authFetch } from "../auth/AuthContext.jsx";
import AccountMenu from "../auth/AccountMenu.jsx";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Settings,
  ArrowLeft,
  CheckCircle2,
  Ban,
  RefreshCw,
} from "lucide-react";
import { quantity } from "../data/real-stock.js";
import KpiScope from "../components/KpiScope.jsx";
import KpiDownload from "../components/KpiDownload.jsx";
import "../styles/real-stock.css";

async function request(url, options) {
  const response = await authFetch(url, { cache: "no-store", ...options });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Action indisponible.");
  return data;
}
export default function AnalysisAdmin() {
  const [tab, setTab] = useState("assets"),
    [page, setPage] = useState(1),
    [filters, setFilters] = useState({
      search: "",
      product: "",
      status: "",
      flag: "",
      scope: "all",
    }),
    [draft, setDraft] = useState(""),
    [reason, setReason] = useState(""),
    [selected, setSelected] = useState([]),
    [version, setVersion] = useState(0),
    [state, setState] = useState({ loading: true }),
    [saving, setSaving] = useState(false),
    [message, setMessage] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setState({ loading: true });
    setSelected([]);
    const query = new URLSearchParams({ ...filters, page });
    request("/api/analysis-selection?" + query, { signal: controller.signal })
      .then((data) => setState({ data }))
      .catch((error) => {
        if (!controller.signal.aborted) setState({ error: error.message });
      });
    return () => controller.abort();
  }, [filters, page, version]);
  const data = state.data;
  const [selectedProducts, setSelectedProducts] = useState([]),
    [productSearch, setProductSearch] = useState("");
  const productRows = (data?.options.products || []).filter((product) =>
    (product.label + " " + product.value)
      .toLocaleLowerCase("fr")
      .includes(productSearch.toLocaleLowerCase("fr")),
  );
  const productsChecked =
    productRows.length > 0 &&
    productRows.every((product) => selectedProducts.includes(product.value));
  const change = (key, value) => {
    setPage(1);
    setFilters((current) => ({ ...current, [key]: value }));
  };
  const save = async (kind, keys, included) => {
    if (saving) return;
    setSaving(true);
    setMessage("");
    try {
      const saved = await request("/api/analysis-selection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, keys, included, reason }),
      });
      try {
        localStorage.setItem(
          "ustock:analysis-revision",
          String(saved.revision),
        );
      } catch {}
      setSelected([]);
      setSelectedProducts([]);
      setVersion((n) => n + 1);
      setMessage(
        included === null
          ? kind === "product"
            ? "Règles produit retirées. Inclusion par défaut."
            : "Décision individuelle retirée. La règle du produit s’applique."
          : `${keys.length} ${kind === "product" ? "produit(s)" : "équipement(s)"} ${included ? "inclus" : "exclus"} : sélection enregistrée.`,
      );
    } catch (error) {
      setMessage(error.message);
    } finally {
      setSaving(false);
    }
  };
  const rule = (kind, key) =>
    data?.selection.rules.find((r) => r.kind === kind && r.key === key);
  const allChecked =
    Boolean(data?.rows.length) &&
    data.rows.every((row) =>
      selected.includes(row.selectionKey || row.serialNumber),
    );
  return (
    <div className="role-operations role-admin">
      <a className="skip-link" href="#admin-content">
        Aller au contenu
      </a>
      <div className="app-shell">
        <aside className="sidebar">
          <div className="sidebar__brand">
            <div className="brand" aria-label="upOwa">
              <span className="brand__up">up</span>
              <span className="brand__o">o</span>
              <span className="brand__wa">wa</span>
              <small className="brand__tagline">tracking des kits</small>
            </div>
          </div>
          <div className="sidebar__eyebrow">Administration locale</div>
          <nav className="sidebar__nav" aria-label="Administration">
            <Link className="nav-item" to="/admin/users">
              <Settings size={19} />
              <span>Utilisateurs</span>
            </Link>
            <Link
              className="nav-item nav-item--active"
              to="/admin"
              aria-current="page"
            >
              <Settings size={19} />
              <span>Périmètre d’analyse</span>
            </Link>
            <Link className="nav-item" to="/directeur">
              <ArrowLeft size={19} />
              <span>Tableau de bord</span>
            </Link>
          </nav>
          <div className="sidebar__bottom">
            <AccountMenu />
          </div>
        </aside>
        <main className="main-content" id="admin-content">
          <header className="topbar">
            <div>
              <p className="page-kicker">Administrateur</p>
              <h1>Équipements retenus dans l’analyse</h1>
              <p className="page-subtitle">
                Kits complets en stock et ventes issues des contrats Upya.
              </p>
            </div>
            <NavbarSearch
              label={
                tab === "products" ? "Rechercher un produit" : "Rechercher"
              }
              value={tab === "products" ? productSearch : draft}
              onChange={(value) => {
                if (tab === "products") setProductSearch(value);
                else {
                  setDraft(value);
                  change("search", value);
                }
              }}
            />
            <button
              className="secondary-button"
              onClick={() => setVersion((n) => n + 1)}
              disabled={saving}
            >
              <RefreshCw size={16} /> Actualiser
            </button>
          </header>
          <p className="notice">
            Les décisions sont conservées après rechargement et appliquées à
            toutes les analyses. Un produit exclu reste exclu, même si un
            équipement avait été inclus individuellement. Les données CRM
            restent inchangées.
          </p>
          {state.loading && <p role="status">Chargement du parc…</p>}
          {state.error && (
            <p className="notice" role="alert">
              {state.error}
            </p>
          )}
          {message && (
            <p className="notice" role="status">
              {message}
            </p>
          )}
          {data && (
            <div className="commercial-content admin-selection">
              <KpiScope />
              <div className="commercial-metrics">
                <article>
                  <span>
                    Stock national avant exclusions
                    <KpiDownload
                      data={data}
                      adminScope="all"
                      count={data.counts.total}
                      title="Parc avant exclusions"
                    />
                  </span>
                  <strong data-admin-count="total">
                    {quantity(data.counts.total)}
                  </strong>
                </article>
                <article>
                  <span>
                    Inclus dans l’analyse
                    <KpiDownload
                      data={data}
                      adminScope="included"
                      count={data.counts.included}
                      title="Inclus dans l’analyse"
                    />
                  </span>
                  <strong data-admin-count="included">
                    {quantity(data.counts.included)}
                  </strong>
                </article>
                <article>
                  <span>
                    Exclus de l’analyse
                    <KpiDownload
                      data={data}
                      adminScope="excluded"
                      count={data.counts.excluded}
                      title="Exclus de l’analyse"
                    />
                  </span>
                  <strong data-admin-count="excluded">
                    {quantity(data.counts.excluded)}
                  </strong>
                </article>
              </div>
              <div className="level-tabs" aria-label="Type de sélection">
                <button
                  aria-pressed={tab === "assets"}
                  onClick={() => setTab("assets")}
                >
                  Par équipement
                </button>
                <button
                  aria-pressed={tab === "products"}
                  onClick={() => setTab("products")}
                >
                  Par produit
                </button>
              </div>
              <label className="admin-reason">
                Motif de la décision (facultatif)
                <input
                  value={reason}
                  maxLength={500}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Exemple : matériel de test, pièce détachée hors périmètre…"
                />
              </label>
              {tab === "products" ? (
                <section className="panel table-panel">
                  <h2>Règles par produit</h2>
                  <div className="admin-actions">
                    <span>
                      {selectedProducts.length} produit(s) sélectionné(s)
                    </span>
                  </div>
                  <div className="admin-actions">
                    <button
                      className="secondary-button"
                      disabled={saving || !selectedProducts.length}
                      onClick={() => save("product", selectedProducts, true)}
                    >
                      <CheckCircle2 size={16} /> Inclure la sélection
                    </button>
                    <button
                      className="secondary-button"
                      disabled={saving || !selectedProducts.length}
                      onClick={() => save("product", selectedProducts, false)}
                    >
                      <Ban size={16} /> Exclure la sélection
                    </button>
                    <button
                      className="secondary-button"
                      disabled={saving || !selectedProducts.length}
                      onClick={() => save("product", selectedProducts, null)}
                    >
                      Rétablir la règle par défaut
                    </button>
                  </div>
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>
                            <input
                              type="checkbox"
                              aria-label="Sélectionner les produits affichés"
                              checked={productsChecked}
                              onChange={(e) =>
                                setSelectedProducts((current) =>
                                  e.target.checked
                                    ? [
                                        ...new Set([
                                          ...current,
                                          ...productRows.map((p) => p.value),
                                        ]),
                                      ]
                                    : current.filter(
                                        (key) =>
                                          !productRows.some(
                                            (p) => p.value === key,
                                          ),
                                      ),
                                )
                              }
                            />
                          </th>
                          <th>Produit / référence</th>
                          <th>Équipements</th>
                          <th>Règle du produit</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {productRows.map((product) => {
                          const decision = rule("product", product.value),
                            included = decision?.included !== false;
                          return (
                            <tr key={product.value}>
                              <td>
                                <input
                                  type="checkbox"
                                  aria-label={`Sélectionner le produit ${product.value}`}
                                  checked={selectedProducts.includes(
                                    product.value,
                                  )}
                                  onChange={(e) =>
                                    setSelectedProducts((current) =>
                                      e.target.checked
                                        ? [...current, product.value]
                                        : current.filter(
                                            (key) => key !== product.value,
                                          ),
                                    )
                                  }
                                />
                              </td>
                              <td>
                                {product.label || "Non renseigné"}
                                <small className="cell-note">
                                  {product.value}
                                </small>
                              </td>
                              <td>{quantity(product.quantity)}</td>
                              <td>
                                {included ? "Inclus par défaut" : "Exclu"}
                                {decision?.reason && (
                                  <small className="cell-note">
                                    {decision.reason}
                                  </small>
                                )}
                              </td>
                              <td>
                                <button
                                  className="secondary-button"
                                  disabled={saving}
                                  onClick={() =>
                                    save("product", [product.value], !included)
                                  }
                                >
                                  {included
                                    ? "Exclure le produit"
                                    : "Inclure le produit"}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              ) : (
                <>
                  <section
                    className="panel admin-filters"
                    aria-label="Filtres des équipements"
                  >
                    <label>
                      Produit
                      <select
                        aria-label="Produit"
                        value={filters.product}
                        onChange={(e) => change("product", e.target.value)}
                      >
                        <option value="">Tous les produits</option>
                        {data.options.products.map((p) => (
                          <option key={p.value} value={p.value}>
                            {p.label || p.value}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      État dans l’analyse
                      <select
                        aria-label="État dans l’analyse"
                        value={filters.status}
                        onChange={(e) => change("status", e.target.value)}
                      >
                        <option value="">Tous les états</option>
                        {data.options.statuses.map((s) => (
                          <option
                            key={s.value || "unknown"}
                            value={s.value || "__unknown__"}
                          >
                            {s.value || "Non renseigné"}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Marqueur CRM
                      <select
                        aria-label="Marqueur CRM"
                        value={filters.flag}
                        onChange={(e) => change("flag", e.target.value)}
                      >
                        <option value="">Tous les marqueurs</option>
                        {data.options.flags.map((f) => (
                          <option
                            key={f.value || "unknown"}
                            value={f.value || "__unknown__"}
                          >
                            {f.value || "Sans marqueur"}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Périmètre
                      <select
                        aria-label="Périmètre"
                        value={filters.scope}
                        onChange={(e) => change("scope", e.target.value)}
                      >
                        <option value="all">Tout le parc</option>
                        <option value="included">Inclus seulement</option>
                        <option value="excluded">Exclus seulement</option>
                      </select>
                    </label>
                  </section>
                  <section className="panel table-panel">
                    <div className="distribution-heading">
                      <div>
                        <h2>Sélection des équipements</h2>
                        <p className="panel__subtitle">
                          {quantity(data.total)} résultats · page {data.page} ·{" "}
                          {selected.length} sélectionné(s) sur cette page
                        </p>
                      </div>
                    </div>
                    <div className="admin-actions">
                      <button
                        className="secondary-button"
                        disabled={saving || !selected.length}
                        onClick={() => save("asset", selected, true)}
                      >
                        <CheckCircle2 size={16} /> Inclure la sélection
                      </button>
                      <button
                        className="secondary-button"
                        disabled={saving || !selected.length}
                        onClick={() => save("asset", selected, false)}
                      >
                        <Ban size={16} /> Exclure la sélection
                      </button>
                      <button
                        className="secondary-button"
                        disabled={saving || !selected.length}
                        onClick={() => save("asset", selected, null)}
                      >
                        Suivre la règle du produit
                      </button>
                    </div>
                    <div className="table-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>
                              <input
                                type="checkbox"
                                aria-label="Sélectionner la page"
                                checked={allChecked}
                                onChange={(e) =>
                                  setSelected(
                                    e.target.checked
                                      ? data.rows.map(
                                          (r) =>
                                            r.selectionKey || r.serialNumber,
                                        )
                                      : [],
                                  )
                                }
                              />
                            </th>
                            <th>Numéro de série</th>
                            <th>Produit</th>
                            <th>État dans l’analyse</th>
                            <th>Marqueur CRM</th>
                            <th>Détenteur</th>
                            <th>Analyse</th>
                            <th>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.rows.map((row) => {
                            const individual = rule(
                                "asset",
                                row.selectionKey || row.serialNumber,
                              ),
                              product = rule(
                                "product",
                                row.productReference || "__unknown__",
                              );
                            return (
                              <tr key={row.selectionKey || row.serialNumber}>
                                <td>
                                  <input
                                    type="checkbox"
                                    aria-label={`Sélectionner ${row.selectionKey || row.serialNumber}`}
                                    checked={selected.includes(
                                      row.selectionKey || row.serialNumber,
                                    )}
                                    onChange={(e) =>
                                      setSelected((current) =>
                                        e.target.checked
                                          ? [
                                              ...current,
                                              row.selectionKey ||
                                                row.serialNumber,
                                            ]
                                          : current.filter(
                                              (id) =>
                                                id !==
                                                (row.selectionKey ||
                                                  row.serialNumber),
                                            ),
                                      )
                                    }
                                  />
                                </td>
                                <td>
                                  {row.serialNumber || "Non renseigné"}
                                  {row.contractNumber && (
                                    <small className="cell-note">
                                      Contrat : {row.contractNumber}
                                    </small>
                                  )}
                                  {row.source && (
                                    <small className="cell-note">
                                      {row.source}
                                    </small>
                                  )}
                                </td>
                                <td>
                                  {row.productName ||
                                    row.productReference ||
                                    "Non renseigné"}
                                </td>
                                <td>{row.crmStatus || "Non renseigné"}</td>
                                <td>{row.crmFlag || "Sans marqueur"}</td>
                                <td>{row.holderName || "Non renseigné"}</td>
                                <td>
                                  <span
                                    className={`status-tag ${row.included ? "status-tag--good" : "status-tag--warning"}`}
                                  >
                                    {row.included ? "Inclus" : "Exclu"}
                                  </span>
                                  <small className="cell-note">
                                    {product?.included === false
                                      ? "Produit exclu"
                                      : individual
                                        ? "Décision individuelle"
                                        : "Inclus par défaut"}
                                  </small>
                                  {(individual?.reason || product?.reason) && (
                                    <small className="cell-note">
                                      {individual?.reason || product?.reason}
                                    </small>
                                  )}
                                </td>
                                <td>
                                  <button
                                    className="link-button"
                                    disabled={
                                      saving ||
                                      (!row.included &&
                                        product?.included === false)
                                    }
                                    title={
                                      product?.included === false
                                        ? "Réinclure le produit pour pouvoir inclure cet équipement"
                                        : undefined
                                    }
                                    onClick={() =>
                                      save(
                                        "asset",
                                        [row.selectionKey || row.serialNumber],
                                        !row.included,
                                      )
                                    }
                                  >
                                    {row.included ? "Exclure" : "Inclure"}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    {!data.rows.length && (
                      <p className="table-empty">
                        Aucun équipement pour ces filtres.
                      </p>
                    )}
                    <div className="pagination-controls">
                      <button
                        className="secondary-button"
                        disabled={saving || page === 1}
                        onClick={() => setPage((n) => n - 1)}
                      >
                        Précédent
                      </button>
                      <span>Page {page}</span>
                      <button
                        className="secondary-button"
                        disabled={saving || !data.hasMore}
                        onClick={() => setPage((n) => n + 1)}
                      >
                        Suivant
                      </button>
                    </div>
                  </section>
                </>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
