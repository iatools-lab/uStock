import {BarChart} from './ApexCharts.jsx';
import ExcelTable from './ExcelTable.jsx';
import {ChartInfo} from './ChartFrame.jsx';
export function CommercialObjectiveInfo({plan,forecast=false}){
 const explanation=!plan?.applicable||!plan.rows?.length?plan?.reason||'Aucun objectif commercial réel disponible pour cette période.':`Objectifs réels du commercial · ${plan.start} au ${plan.end}. Objectif AM prioritaire ; à défaut, somme des DILE. Le report est ajouté une seule fois.${plan.partialMonths?' La période est partielle : la comparaison conserve les objectifs mensuels complets, sans prorata.':''}${forecast?` Besoins à couvrir jusqu’au ${plan.until}, incluant le reste du mois et les objectifs suivants. Le dernier mois est proratisé au nombre de jours couverts.`:''}`;
 return <ChartInfo title="Objectifs commerciaux" explanation={explanation}/>;
}
export default function CommercialObjectiveComparison({plan,analysis,dimension='amId',forecast=false,part='all'}){
 if(!plan?.applicable||!plan.rows?.length)return <p className="decision-note">{plan?.reason||'Aucun objectif commercial réel disponible pour cette période.'}</p>;
 if(dimension==='product'&&!forecast)return <p className="decision-note">Les objectifs commerciaux sont définis par AM et DILE, sans objectif par produit. Consultez les onglets Zones et Area managers pour comparer les réalisations.</p>;
 const groups=new Map();
 for(const r of plan.rows){if(!forecast&&!r.target)continue;const key=dimension==='zone'?r.zone:r.amId;if(!groups.has(key))groups.set(key,{label:dimension==='zone'?r.zone:r.label,key,base:0,carry:0,target:0,sold:0,demand:0});const g=groups.get(key);g.base+=r.base;g.carry+=r.carry;g.target+=r.target;g.demand+=r.forecastDemand;}
 for(const row of analysis.rows){if(row.status!=='DEPLOYED')continue;const key=dimension==='zone'?row.zone:row.amId;if(groups.has(key))groups.get(key).sold+=row.quantity;}
 const rows=[...groups.values()].map(r=>({...r,remaining:Math.max(0,r.target-r.sold),rate:r.target?Math.round(r.sold/r.target*1000)/10:null}));
 return <>
 {part!=='tables'&&<>
 <BarChart title={forecast?'Kits à vendre selon les objectifs commerciaux':'Ventes réalisées et objectifs commerciaux'} rows={rows} value={forecast?'demand':'sold'} seriesSpec={forecast?undefined:[{key:'sold',label:'Ventes sur la période'},{key:'target',label:'Objectif avec report'}]} explanation={forecast?'Chaque barre montre les kits à vendre pour terminer les objectifs en cours et couvrir les objectifs des mois suivants, sur 60 jours. Ce volume est comparé aux prévisions historiques pour préparer le stock.':'La première barre montre les ventes de la période sélectionnée. La seconde montre les objectifs des mois concernés avec le report initial. Les objectifs AM et DILE ne sont pas comptés deux fois.'}/></>}
 {part!=='charts'&&<ExcelTable title={forecast?'Objectifs commerciaux à couvrir':'Réalisation des objectifs commerciaux'} headers={forecast?['Réseau','Kits à vendre sur 60 jours']:['Réseau','Objectifs de base','Report initial','Total à atteindre','Vendus','Reste','Réalisation (%)']} rows={rows.map(r=>forecast?[r.label,r.demand]:[r.label,r.base,r.carry,r.target,r.sold,r.remaining,r.rate])} metadata={[["Source","Objectifs commerciaux enregistrés dans PostgreSQL local"],["Début",plan.start],["Fin",plan.end],["Règle",plan.rule]]}/>}
 </>;
}
