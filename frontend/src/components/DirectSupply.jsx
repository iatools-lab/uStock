import KpiMixCard from './KpiMixCard.jsx';
import {productQuantities} from '../domain/operational-kpi-mix.js';
import {recentFirst} from '../domain/recent-first.js';
import KpiSummaryDownload from './KpiSummaryDownload.jsx';
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus, Trash2, Truck } from "lucide-react";
import { authRequest, useAuth } from "../auth/AuthContext.jsx";
import RequestDialog from "./RequestDialog.jsx";
import StatusTabs from "./StatusTabs.jsx";
import DeliveryNote from "./DeliveryNote.jsx";
import NavbarSlot from "./NavbarSlot.jsx";
import OperationalFilters from "./OperationalFilters.jsx";
import { FilterToolbar } from "./WorkspaceFilters.jsx";
import {
  operationalFilterKeys,
  operationalToday,
  filterShipments,
} from "../domain/operational-filters.js";
const types = { am: "Area manager", dile: "DILE", shop: "Boutique" };
const states = {
  SHIPPED: "À réceptionner",
  RECEIVED: "Réception conforme",
  DISPUTED: "Écart signalé",
  APPROVED: "En préparation",
  PREPARED: "Prête à expédier",
  RESOLVED: "Écart résolu",
};
const total = (s, key) => s.lines.reduce((n, l) => n + Number(l[key] || 0), 0);
export default function DirectSupply({
  sender = false,
  revision = 0,
  legacyRequests = [],
  onLegacyReceive,
  onLegacyOpen,
  hideMetrics = false,
  managerId = "",
  onReceived,
}) {
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries(
    operationalFilterKeys.map((key) => [key, params.get(key) || (!sender&&params.get('period')!=='all'&&!params.get('startDate')&&!params.get('endDate')?(key==='startDate'?operationalToday().slice(0,7)+'-01':key==='endDate'?operationalToday():''):'')]),
  );
  const [filtersOpen, setFiltersOpen] = useState(false);
  const changeFilters = (patch) =>
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      if(!sender&&patch.startDate===''&&patch.endDate==='')next.set('period','all');
      for (const [key, value] of Object.entries(patch)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      return next;
    });
  const { user } = useAuth(),
    [data, setData] = useState(null),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [reload, setReload] = useState(0),
    [busy, setBusy] = useState(false),
    [draft, setDraft] = useState(null),
    [receipt, setReceipt] = useState(null),
    [quantities, setQuantities] = useState({}),
    [note, setNote] = useState(""),
    [recipient, setRecipient] = useState(""),
    [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const selected = data?.recipients?.find(
    (r) => `${r.type}:${r.id}` === recipient,
  );
  const url =
    "/api/direct-shipments?" +
    new URLSearchParams({
      view: sender ? "sender" : "receiver",
      ...(selected ? { type: selected.type, recipientId: selected.id } : {}),
      ...(!sender && managerId && user.role === "admin"
        ? { type: "am", recipientId: managerId }
        : {}),
    });
  useEffect(() => {
    let live = true;
    setError("");
    authRequest(url)
      .then((r) => {
        if (live) setData(r);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [url, reload, revision]);
  const requests = data?.requests || [];
  const allShipments = [
      ...(data?.shipments || []),
      ...legacyRequests
        .filter(
          (r) =>
            !r.directShipmentId &&
            [
              "APPROVED",
              "PREPARED",
              "SHIPPED",
              "RECEIVED",
              "DISPUTED",
              "RESOLVED",
            ].includes(r.status),
        )
        .map((r) => ({
          ...r,
          legacy: r,
          requestId: r.id,
          recipientName: r.managerName,
          recipientId: r.managerId,
          recipientType: "am",
          sentAt: r.shipment?.shippedAt || r.updatedAt,
          receivedBy: r.shipment?.receivedBy,
          receiptNote: r.shipment?.receiptNote,
          senderSignature: r.shipment?.senderSignature,
          receiverSignature: r.shipment?.receiverSignature,
          lines: r.lines
            .filter((l) => l.approved > 0)
            .map((l) => ({
              ...l,
              sent: l.shipped || l.approved,
              received: r.shipment?.receivedAt ? l.received : null,
            })),
        })),
    ],
    shipments = recentFirst(filterShipments(allShipments, filters)),
    shown = shipments.filter(
      (s) =>
        (tab === "all" || s.status === tab) &&
        `${s.id} ${s.recipientName} ${s.lines.map((l) => l.productName).join(" ")}`
          .toLocaleLowerCase("fr")
          .includes(search.toLocaleLowerCase("fr")),
    );
  function openSend(requestId = "") {
    setError("");
    const request = requests.find((r) => r.id === requestId);
    setDraft(
      request
        ? {
            requestKey: crypto.randomUUID(),
            requestId: request.id,
            recipientType: "am",
            recipientId: request.managerId,
            warehouseId: request.warehouseId,
            lines: request.lines
              .filter((l) => l.approved > 0)
              .map((l) => ({ productId: l.productId, quantity: l.approved })),
          }
        : {
            requestKey: crypto.randomUUID(),
            requestId: "",
            recipientType: "am",
            recipientId: "",
            warehouseId: data.catalogue.warehouses[0]?.id || "",
            lines: [{ productId: "", quantity: 1 }],
          },
    );
  }
  useEffect(() => {
    const id = params.get("requestId");
    if (!sender || !data || !id) return;
    if ((data.requests || []).some((r) => r.id === id)) openSend(id);
    else
      setError(
        "Cette demande n’est plus disponible pour un envoi. Actualisez les demandes.",
      );
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.delete("requestId");
        return next;
      },
      { replace: true },
    );
  }, [data, sender, params, setParams]);
  async function submit(body) {
    setBusy(true);
    setError("");
    try {
      await authRequest(url, body);
      setDraft(null);
      setReceipt(null);
      setMessage(sender ? "Expédition envoyée." : "Réception enregistrée.");
      setReload((n) => n + 1);
      onReceived?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  function free(productId) {
    const physical =
      data?.catalogue?.stock.find(
        (s) => s.warehouseId === draft.warehouseId && s.productId === productId,
      )?.quantity || 0;
    const reserved =
      data?.reservations.find(
        (s) => s.warehouseId === draft.warehouseId && s.productId === productId,
      )?.quantity || 0;
    const own =
      requests
        .find((r) => r.id === draft.requestId)
        ?.lines.find((l) => l.productId === productId)?.approved || 0;
    return Math.max(0, physical - reserved + own);
  }
  const discrepancy = receipt?.lines.some(
    (l) =>
      quantities[l.productId] !== "" &&
      Number(quantities[l.productId]) !== l.sent,
  );
  return (
    <section
      className="direct-supply"
      aria-label={
        sender
          ? "Approvisionnements directs"
          : "Réception des approvisionnements"
      }
    >
      <div className="supply-actions direct-actions">
        <NavbarSlot>
          <FilterToolbar
            searchValue={search}
            onSearch={setSearch}
            searchLabel="Rechercher une expédition"
            searchPlaceholder="Référence, kit ou destinataire"
            filters={filters}
            open={filtersOpen}
            onToggle={() => setFiltersOpen((v) => !v)}
            onRefresh={() => setReload((n) => n + 1)}
          />
        </NavbarSlot>

      </div>
      <OperationalFilters
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        filters={filters}
        onChange={changeFilters}
        onReset={() =>
          changeFilters(
            Object.fromEntries(operationalFilterKeys.map((k) => [k,!sender&&k==='startDate'?operationalToday().slice(0,7)+'-01':!sender&&k==='endDate'?operationalToday():""])),
          )
        }
        role={sender ? "supply" : "am"}
        data={
          sender
            ? data
            : {
                catalogue: {
                  products: [
                    ...new Map(
                      allShipments.flatMap((s) =>
                        s.lines.map((l) => [
                          l.productId,
                          { id: l.productId, name: l.productName },
                        ]),
                      ),
                    ).values(),
                  ],
                },
              }
        }
        shipments
        sender={sender}
      />
      {!data && !error && <p role="status">Chargement des expéditions…</p>}
      {data && (
        <>
          {!hideMetrics && (
            <div className="overview-kpis supply-kpis supply-kpis--four">
              {[
                [
                  "Expéditions en attente",
                  shipments.filter((s) => s.status === "SHIPPED").length,
                ],
                [
                  sender ? "Kits envoyés" : "Kits à réceptionner",
                  shipments
                    .filter((s) =>
                      sender
                        ? [
                            "SHIPPED",
                            "RECEIVED",
                            "DISPUTED",
                            "RESOLVED",
                          ].includes(s.status)
                        : s.status === "SHIPPED",
                    )
                    .reduce((n, s) => n + total(s, "sent"), 0),
                ],
                [
                  "Kits réceptionnés",
                  shipments.reduce((n, s) => n + total(s, "received"), 0),
                ],
                [
                  "Expéditions avec écart",
                  shipments.filter((s) => s.status === "DISPUTED").length,
                ],
              ].map(([label, value],index) => (
                <KpiMixCard className="overview-metric" key={label} title={label+' · kits concernés'} products={productQuantities(shipments.filter(s=>index===0?s.status==='SHIPPED':index===3?s.status==='DISPUTED':index===1?!sender?s.status==='SHIPPED':true:true).flatMap(s=>s.lines||[]),index===2?'received':'sent')} valueField="quantity">
                  <div>
                    <span>{label}</span>
                    <Truck size={18} />
                  </div>
                  <strong>{value.toLocaleString("fr-FR")}</strong><KpiSummaryDownload label={label} value={value}/>
                </KpiMixCard>
              ))}
            </div>
          )}
          {!sender && user.role === "admin" && !managerId && (
            <label className="supply-manager-selector">
              Voir les expéditions d’un destinataire
              <select
                aria-label="Destinataire à consulter"
                value={recipient}
                onChange={(e) => {
                  setRecipient(e.target.value);
                  setData((d) => ({ ...d, shipments: [] }));
                }}
              >
                <option value="">Choisir un destinataire</option>
                {data.recipients?.map((r) => (
                  <option key={`${r.type}:${r.id}`} value={`${r.type}:${r.id}`}>
                    {types[r.type]} · {r.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="module-tabs-actions">
          <StatusTabs
            label="État des expéditions"
            value={tab}
            onChange={setTab}
            options={[
              ["all", "Toutes"],
              ["APPROVED", "En préparation"],
              ["PREPARED", "Prêtes"],
              ["SHIPPED", "À réceptionner"],
              ["RECEIVED", "Réceptionnées"],
              ["DISPUTED", "Avec écart"],
              ["RESOLVED", "Résolues"],
            ]}
          />
        {sender && (
          <button
            className="supply-primary"
            disabled={!data || busy}
            onClick={() => openSend()}
          >
            <Plus size={17} />
            Approvisionner
          </button>
        )}
          </div>
          <section className="panel supply-request-table-panel">
            <div className="supply-table-scroll">
              <table className="supply-table">
                <thead>
                  <tr>
                    {[
                      "Expédition",
                      "Destinataire",
                      "Kit",
                      "Envoyé",
                      "Reçu",
                      "Écart",
                      "Statut",
                      "Actions",
                    ].map((h) => (
                      <th key={h} scope="col">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shown.flatMap((s) =>
                    s.lines.map((l, i) => (
                      <tr key={`${s.id}:${l.productId}`}>
                        <td>
                          {s.id.slice(0, 8).toUpperCase()}
                          <small>
                            {s.requestId
                              ? `Demande ${s.requestId.slice(0, 8).toUpperCase()}`
                              : "Sans demande préalable"}
                          </small>
                          <small>
                            {new Date(s.sentAt).toLocaleDateString("fr-FR")}
                          </small>
                        </td>
                        <td>
                          {s.recipientName}
                          <small>{types[s.recipientType]}</small>
                        </td>
                        <td>{l.productName}</td>
                        <td>{l.sent}</td>
                        <td>{l.received ?? "—"}</td>
                        <td>
                          {l.received === null
                            ? "—"
                            : l.received - l.sent > 0
                              ? `+${l.received - l.sent}`
                              : l.received - l.sent}
                        </td>
                        <td>
                          <span className={`supply-status status-${s.status}`}>
                            {states[s.status]}
                          </span>
                          {s.receiptNote && <small>{s.receiptNote}</small>}
                        </td>
                        <td>
                          {i === 0 &&
                            [
                              "SHIPPED",
                              "RECEIVED",
                              "DISPUTED",
                              "RESOLVED",
                            ].includes(s.status) && (
                              <DeliveryNote
                                shipment={{
                                  ...allShipments.find(
                                    (item) => item.id === s.id,
                                  ),
                                  receivedAt:
                                    s.receivedAt ||
                                    s.legacy?.shipment?.receivedAt,
                                  sender: s.sender || s.legacy?.reviewer,
                                }}
                              />
                            )}
                          {!sender && s.status === "SHIPPED" && i === 0 ? (
                            <button
                              className="supply-primary"
                              disabled={busy}
                              onClick={() => {
                                if (s.legacy) {
                                  onLegacyReceive?.(s.legacy);
                                  return;
                                }
                                setError("");
                                setReceipt(
                                  allShipments.find((item) => item.id === s.id),
                                );
                                setNote("");
                                setQuantities(
                                  Object.fromEntries(
                                    allShipments
                                      .find((item) => item.id === s.id)
                                      .lines.map((l) => [l.productId, ""]),
                                  ),
                                );
                              }}
                            >
                              Confirmer la réception
                            </button>
                          ) : s.legacy && i === 0 ? (
                            <button
                              className="secondary-button"
                              onClick={() => onLegacyOpen?.(s.legacy)}
                            >
                              Détails
                            </button>
                          ) : s.receivedBy && i === 0 ? (
                            <small>Confirmée par {s.receivedBy}</small>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    )),
                  )}
                  {!shown.length && (
                    <tr>
                      <td colSpan={8} className="supply-empty">
                        Aucune expédition pour cette sélection.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
      {error && !draft && !receipt && (
        <p role="alert" className="supply-error">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="supply-success">
          {message}
        </p>
      )}
      {draft && (
        <RequestDialog
          title="Nouvel approvisionnement"
          busy={busy}
          onClose={() => setDraft(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit({
                action: "send",
                ...draft,
                lines: draft.lines.map((l) => ({
                  ...l,
                  quantity: Number(l.quantity),
                })),
              });
            }}
          >
            <div className="supply-form-grid">
              <label>
                Origine
                <select
                  aria-label="Demande à approvisionner"
                  value={draft.requestId}
                  onChange={(e) => openSend(e.target.value)}
                >
                  <option value="">Sans demande préalable</option>
                  {requests.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.managerName} · {r.id.slice(0, 8).toUpperCase()}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Type de destinataire
                <select
                  aria-label="Type de destinataire"
                  disabled={Boolean(draft.requestId)}
                  value={draft.recipientType}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      recipientType: e.target.value,
                      recipientId: "",
                    })
                  }
                >
                  {Object.entries(types).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Destinataire
                <select
                  required
                  aria-label="Destinataire"
                  disabled={Boolean(draft.requestId)}
                  value={draft.recipientId}
                  onChange={(e) =>
                    setDraft({ ...draft, recipientId: e.target.value })
                  }
                >
                  <option value="">Choisir</option>
                  {data.catalogue.recipients
                    .filter((r) => r.type === draft.recipientType)
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} · {r.id}
                      </option>
                    ))}
                </select>
              </label>
              {data.catalogue.warehouses.length > 1 && (
                <label>
                  Entrepôt source
                  <select
                    required
                    aria-label="Entrepôt source"
                    disabled={Boolean(draft.requestId)}
                    value={draft.warehouseId}
                    onChange={(e) =>
                      setDraft({ ...draft, warehouseId: e.target.value })
                    }
                  >
                    {data.catalogue.warehouses.map((w) => (
                      <option value={w.id} key={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <h3>Kits à expédier</h3>
            {draft.lines.map((line, i) => (
              <div className="supply-product-line" key={i}>
                <label>
                  Produit
                  <select
                    aria-label={`Produit ${i + 1}`}
                    disabled={Boolean(draft.requestId)}
                    required
                    value={line.productId}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        lines: draft.lines.map((l, j) =>
                          j === i ? { ...l, productId: e.target.value } : l,
                        ),
                      })
                    }
                  >
                    <option value="">Choisir un kit</option>
                    {data.catalogue.products
                      .filter(
                        (p) =>
                          p.id === line.productId ||
                          !draft.lines.some((l) => l.productId === p.id),
                      )
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Quantité
                  <input
                    aria-label={`Quantité ${i + 1}`}
                    readOnly={Boolean(draft.requestId)}
                    type="number"
                    required
                    min="1"
                    max={line.productId ? free(line.productId) : 100000}
                    step="1"
                    value={line.quantity}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        lines: draft.lines.map((l, j) =>
                          j === i ? { ...l, quantity: e.target.value } : l,
                        ),
                      })
                    }
                  />
                  <small>Disponible : {free(line.productId)}</small>
                </label>
                <button
                  className="supply-icon-button"
                  type="button"
                  aria-label={`Retirer le produit ${i + 1}`}
                  disabled={
                    Boolean(draft.requestId) || draft.lines.length === 1
                  }
                  onClick={() =>
                    setDraft({
                      ...draft,
                      lines: draft.lines.filter((_, j) => j !== i),
                    })
                  }
                >
                  <Trash2 size={17} />
                </button>
              </div>
            ))}
            <button
              type="button"
              className="secondary-button"
              disabled={
                Boolean(draft.requestId) ||
                draft.lines.length >= data.catalogue.products.length
              }
              onClick={() =>
                setDraft({
                  ...draft,
                  lines: [...draft.lines, { productId: "", quantity: 1 }],
                })
              }
            >
              <Plus size={15} />
              Ajouter un produit
            </button>
            {error && (
              <p role="alert" className="supply-error">
                {error}
              </p>
            )}
            <div className="supply-detail-actions">
              <button
                className="supply-primary"
                disabled={busy || !draft.warehouseId}
              >
                {busy ? "Envoi…" : "Envoyer l’expédition"}
              </button>
            </div>
          </form>
        </RequestDialog>
      )}
      {receipt && (
        <RequestDialog
          title="Confirmer la réception"
          busy={busy}
          onClose={() => setReceipt(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit({
                action: "receive",
                id: receipt.id,
                version: receipt.version,
                note,
                lines: receipt.lines.map((l) => ({
                  productId: l.productId,
                  quantity: Number(quantities[l.productId]),
                })),
              });
            }}
          >
            <p>
              <strong>{receipt.recipientName}</strong> ·{" "}
              {receipt.id.slice(0, 8).toUpperCase()}
            </p>
            <div className="supply-table-scroll">
              <table className="supply-table">
                <thead>
                  <tr>
                    <th>Kit</th>
                    <th>Envoyé</th>
                    <th>Compté à réception</th>
                    <th>Écart</th>
                  </tr>
                </thead>
                <tbody>
                  {receipt.lines.map((l) => (
                    <tr key={l.productId}>
                      <td>{l.productName}</td>
                      <td>{l.sent}</td>
                      <td>
                        <input
                          aria-label={`Reçu ${l.productName}`}
                          type="number"
                          min="0"
                          max="100000"
                          step="1"
                          required
                          value={quantities[l.productId]}
                          onChange={(e) =>
                            setQuantities({
                              ...quantities,
                              [l.productId]: e.target.value,
                            })
                          }
                        />
                      </td>
                      <td>
                        {quantities[l.productId] === ""
                          ? "—"
                          : Number(quantities[l.productId]) - l.sent}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {discrepancy && (
              <label className="supply-note">
                Écarts constatés
                <textarea
                  required
                  maxLength={1000}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Ex. : 2 kits manquants…"
                />
              </label>
            )}
            {error && (
              <p role="alert" className="supply-error">
                {error}
              </p>
            )}
            <div className="supply-detail-actions">
              <button
                className="supply-primary"
                disabled={
                  busy ||
                  Object.values(quantities).some((v) => v === "") ||
                  (discrepancy && !note.trim())
                }
              >
                {discrepancy
                  ? "Valider avec les écarts"
                  : "Valider — tout est OK"}
              </button>
            </div>
          </form>
        </RequestDialog>
      )}
    </section>
  );
}
