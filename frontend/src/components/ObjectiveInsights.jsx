import KpiMixCard from './KpiMixCard.jsx';
import ExcelTable from './ExcelTable.jsx';
import {Boxes} from 'lucide-react';
import KpiSummaryDownload from './KpiSummaryDownload.jsx';
import TablePagination,{useTablePage} from './TablePagination.jsx';
import {BarChart,TrendChart} from './ApexCharts.jsx';
import {ExcelButton} from './ExcelTable.jsx';
const n=v=>Number(v||0).toLocaleString('fr-FR');
export default function ObjectiveInsights({rows,salesView,month,children}){
 const tablePage=useTablePage(rows);
 const months=[...new Set(rows.map(r=>r.month))].sort();
 const series=months.map(month=>{const selected=rows.filter(r=>r.month===month);return {month,base:selected.reduce((s,r)=>s+r.base,0),sold:selected.reduce((s,r)=>s+r.sold,0)};});
 const participants=[...new Set(rows.map(r=>r.participantId))];
 const last=months.at(-1),latest=rows.filter(r=>r.month===last);
 const achieved=latest.filter(r=>r.attainment>=100).length;
 const pending=latest.reduce((s,r)=>s+(r.remaining||0),0);
 const totals=series.reduce((s,r)=>({base:s.base+r.base,sold:s.sold+r.sold}),{base:0,sold:0});
 const ranking=participants.map(id=>{const group=rows.filter(r=>r.participantId===id);return {id,label:group[0].participantName,quantity:group.reduce((s,r)=>s+r.sold,0)};}).sort((a,b)=>b.quantity-a.quantity);
 return <>
  <div className="overview-kpis supply-kpis supply-kpis--four">{(salesView?[['Kits vendus sur la période',totals.sold],['DILE avec des ventes',ranking.filter(r=>r.quantity>0).length],['Meilleur volume DILE',ranking[0]?.quantity||0]]:[['Objectifs de base sur la période',totals.base],['Kits vendus sur la période',totals.sold],[`Objectifs atteints · ${last||'—'}`,achieved],[`Reste à vendre · ${last||'—'}`,pending]]).map(([label,value],index)=><KpiMixCard className="overview-metric" key={label} title={label} detail={<><p>Les objectifs sont définis par participant, sans ventilation par produit.</p><ExcelTable title={label} headers={["Mois","Participant","Objectif de base","Report","Total attendu","Ventes","Reste"]} rows={(salesView?(index===1?rows.filter(r=>r.sold>0):index===2?rows.filter(r=>r.participantId===ranking[0]?.id):rows):index===2?latest.filter(r=>r.attainment>=100):index===3?latest:rows).map(r=>[r.month,r.participantName,r.base,r.carry,r.effective,r.sold,r.remaining])}/></>}><div><span>{label}</span><Boxes size={19}/></div><strong>{n(value)}</strong><KpiSummaryDownload label={label} value={value} headers={["Mois","Participant","Objectif de base","Report","Total attendu","Ventes","Reste"]} rows={rows.map(r=>[r.month,r.participantName,r.base,r.carry,r.effective,r.sold,r.remaining])} metadata={[["Source","Upya"],["Période",month||"Tous les mois"]]}/></KpiMixCard>)}</div>
  {children}
  {series.length>0&&(month?<BarChart title={salesView?`Ventes par DILE · ${month}`:`Ventes et objectifs avec report · ${month}`} rows={salesView?ranking:latest.map(r=>({label:r.participantName,sold:r.sold,effective:r.effective}))} seriesSpec={salesView?undefined:[{key:'sold',label:'Vendus'},{key:'effective',label:'Objectif avec report'}]} explanation="Comparez les participants sur le mois indiqué. Les ventes de leur équipe sont incluses. Le report concerne uniquement les objectifs non atteints avant ce mois."/>:<TrendChart title={salesView?'Évolution mensuelle des ventes':'Objectifs de base et ventes par mois'} data={series} series={salesView?[{key:'sold',label:'Vendus'}]:[{key:'base',label:'Objectifs de base'},{key:'sold',label:'Vendus'}]} explanation="Chaque point représente un mois. Les ventes et les nouveaux objectifs sont comptés une seule fois. Les reports ne sont pas inclus dans la courbe des objectifs de base : consultez le tableau pour le total à atteindre de chaque mois."/>)}
  {/* {salesView&&ranking.length>0&&<BarChart title="Contribution des DILE aux ventes de la période" rows={ranking} explanation="Chaque barre additionne les ventes du DILE et de son équipe pendant la période affichée. Une vente est comptée une seule fois pour son DILE."/>} */}
  {salesView&&<section className="panel supply-request-table-panel"><div className="supply-module-heading"><h2>Détail des ventes par DILE et par mois</h2><ExcelButton title="Ventes DILE" headers={['Mois','Zone','DILE','Ventes totales']} rows={rows.map(r=>[r.month,r.zone,r.participantName,r.sold])} metadata={[["Source",'Upya']]}/></div><div className="supply-table-scroll"><table className="supply-table"><thead><tr>{['Mois','Zone','DILE','Total vendu'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{tablePage.rows.map(r=><tr key={`${r.participantId}:${r.zone}:${r.month}`}><td>{r.month}</td><td>{r.zone}</td><td>{r.participantName}</td><td><strong>{n(r.sold)}</strong></td></tr>)}</tbody></table></div><TablePagination {...tablePage} label="Pagination des ventes"/></section>}
 </>;
}
