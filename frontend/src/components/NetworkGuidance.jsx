import {useEffect,useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {authRequest} from '../auth/AuthContext.jsx';
import {operationalToday} from '../domain/operational-filters.js';
import {commercialNetworks} from '../domain/commercial-overview.js';
import {BarChart} from './ApexCharts.jsx';
import {ChartInfo} from './ChartFrame.jsx';
import {ExcelButton} from './ExcelTable.jsx';
import TablePagination,{useTablePage} from './TablePagination.jsx';
export default function NetworkGuidance({role,managerId,data,search=''}){
 const [state,setState]=useState({loading:true}),[params]=useSearchParams();
 const today=operationalToday(),end=[params.get('endDate')||params.get('date')||today,today].sort()[0],month=end.slice(0,7),start=[params.get('startDate')||month+'-01',month+'-01'].sort().at(-1);
 useEffect(()=>{if(role==='supply'){setState({});return;}if(role==='am'&&!managerId){setState({});return;}let live=true;setState({loading:true});authRequest('/api/sales-objectives?'+new URLSearchParams({month,startDate:start,endDate:end,...(role==='am'?{scope:'am',managerId}: {})})).then(result=>{if(live)setState({data:result});}).catch(e=>{if(live)setState({error:e.message});});return()=>{live=false;};},[role,managerId,month,start,end]);
 const estimates=data.catalogue?.estimates||[],am=role==='am';
 const networks=commercialNetworks(state.data?.rows||[],estimates,{amId:params.get('amId')||'',search});
 const dileNetworks=commercialNetworks((state.data?.rows||[]).filter(r=>r.kind==='dile'&&(!params.get('dileId')||r.participantId===params.get('dileId'))).map(r=>({...r,kind:'am'})),[],{search});
 const rows=am?(state.data?.rows||[]).filter(r=>r.kind==='dile'&&(!params.get('dileId')||r.participantId===params.get('dileId'))&&r.remaining>0&&[r.participantId,r.participantName,r.zone].join(' ').toLocaleLowerCase('fr').includes(search.toLocaleLowerCase('fr'))).map(r=>{const e=estimates.filter(e=>e.managerId===managerId);return {...r,id:r.participantId,label:r.participantName,zones:r.zone,target:r.effective,stock:e.length?e.reduce((s,r)=>s+r.stock,0):null,need:e.length?e.reduce((s,r)=>s+r.estimatedNeed,0):null,rate:r.attainment};}).sort((a,b)=>b.remaining-a.remaining):networks;
 const page=useTablePage(rows);
 if(role==='supply')return null;
 if(state.loading)return <p role="status">Chargement des réseaux à accompagner…</p>;
 if(state.error)return <p role="status">Priorités commerciales indisponibles : {state.error}</p>;
 if(!state.data||state.data.chooseManager)return null;
 const headers=['Zone',am?'DILE':'Area manager','Objectif avec report','Vendus sur la période','Reste à vendre','Réalisation du mois (%)',am?'Stock réseau AM':'Stock réseau','Besoin estimé réseau'];
 const cells=r=>[r.zones,r.label,r.target,r.sold,r.remaining,r.rate??'Non défini',r.stock??'Non disponible',r.need??'Non disponible'];
 return <section>
  {am&&<>
   <div className="operational-summary-charts">
    <BarChart title="Reste à vendre pour atteindre les objectifs" rows={dileNetworks.filter(r=>r.target>0&&r.remaining>0)} value="remaining" unit="kits à vendre" explanation={'Chaque barre représente un DILE de votre réseau. Elle montre les kits qu’il doit encore vendre pour atteindre son objectif du mois '+month+', report inclus. Les ventes de ses agents sont comprises, jusqu’au '+end+'. Un DILE qui a atteint son objectif n’apparaît pas dans ce graphique.'}/>
    <BarChart title="Réalisation des objectifs par DILE" rows={dileNetworks.filter(r=>r.rate!=null).sort((a,b)=>a.rate-b.rate)} value="rate" unit="% réalisés" explanation={'Chaque barre montre la part de l’objectif mensuel déjà réalisée par un DILE et son équipe au '+end+'. À 100 %, l’objectif est atteint. Au-dessus de 100 %, il est dépassé. Les DILE sans objectif ne sont pas présentés comme ayant échoué.'}/>
   </div>
   <BarChart title="Contribution des DILE aux ventes" rows={[...dileNetworks].sort((a,b)=>b.sold-a.sold)} value="sold" unit="kits vendus" explanation={'Ventes du '+start+' au '+end+' pour chaque DILE de votre réseau, y compris celles des agents qu’il supervise. Chaque vente est comptée une seule fois pour son DILE. Ce graphique conserve les DILE qui ont déjà atteint leurs objectifs.'}/>
  </>}
  {!am&&<div className="operational-summary-charts">
   <BarChart title="Reste à vendre pour atteindre les objectifs" rows={networks.filter(r=>r.target>0&&r.remaining>0)} value="remaining" unit="kits à vendre" explanation="Chaque barre indique les ventes encore nécessaires pour atteindre l’objectif mensuel, report inclus. Les réseaux sont classés du plus grand retard au plus petit. Les ventes de toute l’équipe sont comptées jusqu’à la date de fin choisie."/>
   <BarChart title="Objectif restant non couvert par le stock" rows={networks.filter(r=>r.stock!=null&&r.target>0&&r.remaining>r.stock).map(r=>({...r,uncovered:Math.max(0,r.remaining-r.stock)}))} value="uncovered" unit="kits manquants" explanation="Compare le reste à vendre du mois aux kits disponibles dans le réseau. Une barre signifie que même la vente de tout ce stock ne couvrirait pas l’objectif restant. Ce signal sert à prioriser le réapprovisionnement ; il ne remplace pas la prévision par produit."/>
  </div>}
  <section className="panel table-panel supply-request-table-panel"><div className="supply-module-heading"><h2>Réseaux à accompagner</h2><div className="supply-inline-actions">
   <ChartInfo title="Priorités commerciales" explanation={'Objectifs du mois '+month+'. Ventes du '+start+' au '+end+'. Les réseaux sont classés selon le reste à vendre. Le taux et le reste utilisent toutes les ventes du mois jusqu’à la date de fin. Le stock et le besoin sont les dernières estimations disponibles, sans ventilation des objectifs par produit.'+(am?' Le stock indiqué concerne tout votre réseau AM, pas chaque DILE.':' Un taux non défini signifie qu’aucun objectif n’est fixé pour ce réseau sur ce mois.')}/>
   <ExcelButton title="Réseaux à accompagner" headers={headers} rows={rows.map(cells)} metadata={[['Mois',month],['Début des ventes',start],['Fin des ventes',end],['Source','Objectifs commerciaux et ventes Upya']]}/>
  </div></div><div className="supply-table-scroll"><table className="supply-table"><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{page.rows.map(r=><tr key={r.id+':'+r.zones}>{cells(r).map((v,i)=><td key={i}>{typeof v==='number'?v.toLocaleString('fr-FR'):v}</td>)}</tr>)}{!rows.length&&<tr><td colSpan={headers.length}>Aucun réseau pour cette sélection.</td></tr>}</tbody></table></div><TablePagination {...page} label="Pagination des réseaux à accompagner"/></section>
 </section>;
}
