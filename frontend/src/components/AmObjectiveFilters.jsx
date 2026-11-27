import {X} from 'lucide-react';
import {operationalToday,periodFilter} from '../domain/operational-filters.js';
import {monthEnd} from '../../shared/sales-objectives.js';
export default function AmObjectiveFilters({open,onClose,params,onChange,participants=[],personal=false}){
 if(!open)return null;
 const today=operationalToday(),all=params.get('period')==='all',month=params.get('month');
 const start=params.get('startDate')||(all?'':(month||today.slice(0,7))+'-01');
 const end=params.get('endDate')||(all?'':month&&month<today.slice(0,7)?monthEnd(month):today);
 const quick=['today','month','quarter'].find(key=>{const dates=periodFilter(key,today);return dates.startDate===start&&dates.endDate===end;})||(all?'all':'custom');
 function choose(value){
  const dates=value==='custom'?{startDate:start||today,endDate:end||today}:periodFilter(value,today);
  onChange({...dates,month:'',period:value==='all'?'all':'custom'});
 }
 return <section id="live-filters" className="panel workspace-filters workspace-filters--am" aria-label="Filtres des objectifs">
  <div className="workspace-filter-heading"><strong>Mon réseau</strong><div>
   <button className="link-button" onClick={()=>onChange({period:'',month:'',startDate:'',endDate:'',dileId:''})}>Réinitialiser</button>
   <button className="secondary-button" aria-label="Fermer les filtres" onClick={onClose}><X size={16}/></button>
  </div></div>
  <div className="workspace-filter-grid">
   <label>Période<select aria-label="Période des objectifs" value={quick} onChange={e=>choose(e.target.value)}>
    <option value="today">Aujourd’hui</option><option value="month">Ce mois</option><option value="quarter">Ce trimestre</option><option value="custom">Dates personnalisées</option><option value="all">Toutes les périodes</option>
   </select></label>
   <label>Du<input aria-label="Début de période" type="date" max={end||today} value={start} onChange={e=>onChange({startDate:e.target.value,endDate:end||today,period:'custom',month:''})}/></label>
   <label>Au<input aria-label="Fin de période" type="date" min={start||undefined} max={today} value={end} onChange={e=>onChange({endDate:e.target.value,startDate:start||today,period:'custom',month:''})}/></label>
   <label>DILE<select aria-label="DILE des objectifs" disabled={personal} value={personal?'':params.get('dileId')||''} onChange={e=>onChange({dileId:e.target.value})}>
    <option value="">Tous mes DILE</option>{participants.filter(p=>p.kind==='dile').map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
   </select></label>
  </div>
 </section>;
}
