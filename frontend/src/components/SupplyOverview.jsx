import {supplyOverview} from '../domain/supply-overview.js';
import {BarChart} from './ApexCharts.jsx';
import {ExcelButton} from './ExcelTable.jsx';
import TablePagination,{useTablePage} from './TablePagination.jsx';
import {supplyStates} from '../domain/supply-navigation.js';
function SummaryTable({title,headers,rows}){
 const page=useTablePage(rows);
 return <section className="panel supply-request-table-panel"><div className="supply-module-heading"><h2>{title}</h2><ExcelButton title={title} headers={headers} rows={rows}/></div><div className="supply-table-scroll"><table className="supply-table"><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{page.rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{typeof c==='number'?c.toLocaleString('fr-FR'):c}</td>)}</tr>)}{!rows.length&&<tr><td colSpan={headers.length}>Aucune donnée sur cette période.</td></tr>}</tbody></table></div><TablePagination {...page} label={'Pagination : '+title}/></section>;
}
export default function SupplyOverview({data}){
 const {products,deliveries}=supplyOverview(data);
 const stages=[['SHIPPED','En transit'],['RECEIVED','Réceptionnées'],['DISPUTED','Avec écart'],['RESOLVED','Écarts résolus']].map(([status,label])=>({label,quantity:deliveries.filter(s=>s.status===status).length}));
 return <>
  <div className="operational-summary-charts">
   <BarChart title="Stock central et demandes à couvrir" rows={products} seriesSpec={[{key:'free',label:'Stock libre'},{key:'reserved',label:'Réservé'},{key:'requested',label:'Demandé, à valider'}]} explanation="Le stock libre est le stock central moins les réservations. Les demandes à valider ne sont pas encore réservées. Un produit manquant ne peut pas être remplacé par un autre produit."/>
   <BarChart title="État des expéditions" rows={stages} unit="expéditions" explanation="Chaque expédition est comptée une seule fois, qu’elle provienne d’une demande ou d’un approvisionnement direct. Un écart signifie qu’une quantité reçue diffère de celle envoyée."/>
  </div>
  <SummaryTable title="Disponibilité par produit" headers={['Kit','Stock central','Réservé','Libre','Demandé à valider','Validé à expédier','Manque pour les demandes à valider']} rows={products.map(p=>[p.label,p.stock,p.reserved,p.free,p.requested,p.approved,p.missing])}/>
  <SummaryTable title="Suivi des dernières expéditions" headers={['Référence','Destinataire','Date d’envoi','Statut','Envoyé','Reçu','Écarts en unités']} rows={deliveries.map(s=>[s.id.slice(0,8).toUpperCase(),s.recipientName||'—',s.sentAt?new Date(s.sentAt).toLocaleDateString('fr-FR',{timeZone:'Africa/Douala'}):'—',supplyStates[s.status]||s.status,s.sent,s.received??'En attente',s.difference??'En attente'])}/>
 </>;
}
