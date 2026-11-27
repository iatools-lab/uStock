import { Link, useSearchParams } from "react-router-dom";
import NetworkGuidance from './NetworkGuidance.jsx';
import SupplyOverview from './SupplyOverview.jsx';
import CommercialSalesSummary from './CommercialSalesSummary.jsx';
import { operationalFilterKeys } from "../domain/operational-filters.js";
import { BarChart } from "./ApexCharts.jsx";
import { supplyStates,supplyMenuPath } from "../domain/supply-navigation.js";
import {productQuantities} from '../domain/operational-kpi-mix.js';
import TablePagination,{useTablePage} from './TablePagination.jsx';
import '../styles/operational-summary.css';

export default function SupplySummary({
  data,
  role,
  basePath,
  managerId,
  onOpen,
  onDeclare,
  search = '',
}) {
  const [params] = useSearchParams();
  const requests = data.requests || [],
    am = role === "am",
    supply = role === "supply";
  const link = (page, tab) =>
    `${basePath}/${supplyMenuPath(role,page)}?${new URLSearchParams({ ...Object.fromEntries([...params].filter(([key]) => operationalFilterKeys.includes(key))), ...(am ? { managerId } : {}), ...(tab ? { tab } : {}) })}`;
  const actions = am
    ? [
        ["Déclarer un besoin", "besoins", "propose"],
        ["Confirmer une réception", "livraisons", "confirm"],
        ["Consulter mon stock", "", "products"],
      ]
    : supply
      ? [
          ["Traiter les demandes", "", "pending"],
          ["Approvisionner", "approvisionnement", ""],
          ["Consulter le stock disponible", "stock", ""],
        ]
      : [
          ["Définir les objectifs", "objectifs", ""],
          ["Comparer les performances", "performance", ""],
          ["Vérifier les propositions", "", "verify"],
          ["Consulter le stock national", "stock", ""],
          ["Suivre les livraisons", "livraisons", "confirm"],
        ];
  const statuses = am
    ? ["PROPOSED", "SUBMITTED", "APPROVED", "PREPARED", "SHIPPED", "DISPUTED"]
    : supply
      ? ["SUBMITTED", "APPROVED", "PREPARED", "SHIPPED", "DISPUTED"]
      : [
          "PROPOSED",
          "SUBMITTED",
          "APPROVED",
          "PREPARED",
          "SHIPPED",
          "DISPUTED",
        ];
  const rows = statuses.map((status) => ({
    key: status,
    label: supplyStates[status],
    quantity: requests.filter((r) => r.status === status).length,
  }));
  const pendingStates=am?['PROPOSED','SHIPPED','DISPUTED']:supply?['SUBMITTED','APPROVED','PREPARED','DISPUTED']:['PROPOSED','DISPUTED'];
  const pending = [...requests].filter(r=>pendingStates.includes(r.status)&&[r.id,r.managerName,r.author].join(' ').toLocaleLowerCase('fr').includes(search.toLocaleLowerCase('fr')))
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  const pendingPage=useTablePage(pending);
  const recent=pendingPage.rows;
  const volumeStates=am?['PROPOSED','SUBMITTED']:supply?['APPROVED','PREPARED']:['PROPOSED'];
  const volume=productQuantities(requests.filter(r=>volumeStates.includes(r.status)).flatMap(r=>r.lines||[]),supply?'approved':'requested',data.catalogue?.products).map(r=>({...r,label:r.name}));
  const volumeTitle=am?'Kits demandés par produit':supply?'Kits à préparer par produit':'Kits proposés par produit';
  return (
    <div className="supply-summary">
      {role==='commercial'&&<CommercialSalesSummary selectionRevision={data.catalogue?.selectionRevision}/>}
      <div className="operational-summary-charts">
      <BarChart
        title="Demandes par statut"
        rows={rows}
        unit="demandes"
        explanation="Chaque barre compte les demandes à une étape du circuit. Les demandes terminées ou annulées ne sont pas comptées ici. Les raccourcis vous permettent de passer à l’action."
      />
      <BarChart title={volumeTitle} rows={volume} unit="kits" explanation={supply?'Quantités validées des demandes approuvées ou préparées, encore non expédiées. Les approvisionnements directs ne sont pas inclus.':am?'Quantités de kits des besoins proposés ou transmis, encore en attente de validation.':'Quantités de kits des propositions AM à vérifier avant transmission à la supply chain.'}/>
      </div>
      {supply&&<SupplyOverview data={data}/>}
      <NetworkGuidance role={role} managerId={managerId} data={data} search={search}/>
      <section className="panel supply-request-table-panel">
        <h2>Actions rapides</h2>
        <div className="supply-summary-shortcuts">
          {actions.map(([label, page, tab]) => (
            <Link
              key={label}
              className="secondary-button"
              to={link(page, tab)}
              onClick={
                am && label === "Déclarer un besoin" && onDeclare
                  ? (e) => {
                      e.preventDefault();
                      onDeclare();
                    }
                  : undefined
              }
            >
              {label}
            </Link>
          ))}
        </div>
      </section>
      <section className="panel supply-request-table-panel">
        <h2>{am?'Mes demandes à suivre':supply?'Demandes à traiter et à expédier':'Propositions à vérifier et écarts à suivre'}</h2>
        <div className="supply-table-scroll">
          <table className="supply-table">
            <thead>
              <tr>
                <th>Référence</th>
                {!am && <th>Area manager</th>}
                <th>Statut</th>
                <th>Kits demandés</th>
                <th>Livraison souhaitée</th>
                <th>Mise à jour</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((r) => (
                <tr key={r.id}>
                  <td>{r.id.slice(0, 8).toUpperCase()}</td>
                  {!am && <td>{r.managerName}</td>}
                  <td>{supplyStates[r.status]}</td>
                  <td>{(r.lines||[]).reduce((s,l)=>s+Number(l.requested||0),0).toLocaleString('fr-FR')}</td>
                  <td>{r.neededOn?new Date(r.neededOn).toLocaleDateString('fr-FR',{timeZone:'Africa/Douala'}):'—'}</td>
                  <td>{r.updatedAt?new Date(r.updatedAt).toLocaleDateString('fr-FR',{timeZone:'Africa/Douala'}):'—'}</td>
                  <td>
                    <button
                      className="secondary-button"
                      onClick={() => onOpen(r)}
                    >
                      Détails
                    </button>
                  </td>
                </tr>
              ))}
              {!recent.length && (
                <tr>
                  <td colSpan={am ? 6 : 7}>Aucune demande en attente d’action.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <TablePagination {...pendingPage} label="Pagination des demandes à suivre"/>
      </section>
    </div>
  );
}
