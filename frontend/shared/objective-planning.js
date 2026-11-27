import {objectiveLedger,nextMonth,monthEnd} from './sales-objectives.js';
const addDays=(date,n)=>new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10);
// AM and DILE targets describe overlapping networks. Prefer an explicit AM target.
export function buildObjectivePlan({targets,participants,sales,start,end,horizon=60,filters={}}){
 horizon=Math.min(60,Math.max(1,Number(horizon)||60));
 const restricted=['product','holderId','shopId','holderKind','region','department','arrondissement'].some(k=>filters[k]);
 if(restricted)return {applicable:false,reason:'Les objectifs sont définis par réseau, sans détail par produit ou détenteur. Retirez les filtres détaillés pour les comparer.',rows:[]};
 const groups=new Map(),catalogue=new Map(participants.map(p=>[`${p.kind}:${p.id}`,p]));
 for(const t of targets){const p=catalogue.get(`${t.kind}:${t.participantId}`);const amId=t.kind==='am'?t.participantId:p?.managerId;if(!amId)continue;
  if(filters.zone&&t.zone!==filters.zone||filters.amId&&amId!==filters.amId)continue;
  const key=JSON.stringify([amId,t.zone,t.month]);if(!groups.has(key))groups.set(key,{am:[],dile:[]});groups.get(key)[t.kind].push(t);
 }
 const consolidated=[];
 for(const [key,g] of groups){const [amId,zone,month]=JSON.parse(key),source=g.am.length?g.am:g.dile;
  consolidated.push({kind:'am',participantId:amId,participantName:catalogue.get(`am:${amId}`)?.name||amId,zone,month,quantity:source.reduce((s,t)=>s+t.quantity,0),origin:g.am.length?'AM':'DILE'});
 }
 const firstMonth=start.slice(0,7),lastMonth=end.slice(0,7),until=addDays(end,horizon),futureMonth=until.slice(0,7);
 const opening=objectiveLedger(consolidated,sales,firstMonth,lastMonth),closing=objectiveLedger(consolidated,sales,lastMonth,lastMonth),keys=new Map();
 for(const t of consolidated)if(t.month<=futureMonth){const key=JSON.stringify([t.participantId,t.zone]);keys.set(key,{amId:t.participantId,label:t.participantName,zone:t.zone,base:0,carry:0,target:0,remaining:0,forecastDemand:0,months:[]});}
 for(const r of keys.values()){
  const own=consolidated.filter(t=>t.participantId===r.amId&&t.zone===r.zone);
  r.carry=opening.find(t=>t.participantId===r.amId&&t.zone===r.zone)?.carry||0;
  r.base=own.filter(t=>t.month>=firstMonth&&t.month<=lastMonth).reduce((s,t)=>s+t.quantity,0);r.target=r.base+r.carry;
  r.months=own.filter(t=>t.month>=firstMonth&&t.month<=lastMonth).map(t=>t.month);
  r.remaining=closing.find(t=>t.participantId===r.amId&&t.zone===r.zone)?.remaining||0;
  r.forecastDemand=r.remaining;
  for(const t of own.filter(t=>t.month>lastMonth&&t.month<=futureMonth)){
   const days=Number(monthEnd(t.month).slice(-2)),covered=t.month===futureMonth?Number(until.slice(-2)):days;
   r.forecastDemand+=Math.ceil(t.quantity*covered/days);
  }
 }
 return {applicable:true,rows:[...keys.values()],start,end,until,horizon,partialMonths:start.slice(-2)!=='01'||end!==monthEnd(lastMonth),rule:'Objectif AM prioritaire ; sinon somme des objectifs DILE. Report ajouté une seule fois. Objectifs mensuels complets pour la comparaison.'};
}

export function applyObjectiveForecast(forecast,plan,dimension,horizon,buffer){
 if(!plan?.applicable||!plan.rows.length)return forecast;
 // Start from AM/product detail: allocating at zone level would let one AM cover another's deficit.
 const detail=forecast.detail.map(r=>({...r}));let unallocated=0;
 for(const goal of plan.rows){
  const cells=detail.filter(r=>r.id===goal.amId),sold=cells.reduce((s,r)=>s+r.sold,0);
  if(!sold){unallocated+=goal.forecastDemand;continue;}
  const target=Math.ceil(goal.forecastDemand*(horizon+buffer)/horizon);let assigned=0;
  const allocations=cells.map(r=>{const raw=target*r.sold/sold,quantity=Math.floor(raw);assigned+=quantity;return {r,quantity,fraction:raw-quantity};}).sort((a,b)=>b.fraction-a.fraction);
  for(let i=0;i<target-assigned;i++)allocations[i%allocations.length].quantity++;
  for(const {r,quantity} of allocations){r.target=Math.max(r.target,quantity);r.need=Math.max(r.need,r.target-r.stock);}
 }
 const groups=new Map(),products=new Map();for(const r of detail){const goal=plan.rows.find(g=>g.amId===r.id);const id=dimension==='product'?r.product:dimension==='zone'?goal?.zone||r.zone||'__unknown__':r.id;const label=dimension==='product'?r.productName:dimension==='zone'?id:r.label;const key=JSON.stringify([id,r.product]);if(!products.has(key))products.set(key,{...r,id,label,sold:0,stock:0,target:0,need:0,daily:0});const p=products.get(key);for(const k of ['sold','stock','target','need','daily'])p[k]+=r[k];}
 for(const r of products.values()){if(!groups.has(r.id))groups.set(r.id,{id:r.id,label:r.label,sold:0,stock:0,target:0,need:0,daily:0});for(const k of ['sold','stock','target','need','daily'])groups.get(r.id)[k]+=r[k];}
 const rows=[...groups.values()].sort((a,b)=>b.need-a.need);return {rows,detail:[...products.values()],unallocatedObjective:unallocated,totals:rows.reduce((s,r)=>{for(const k of ['sold','stock','target','need','daily'])s[k]+=r[k];return s;},{sold:0,stock:0,target:0,need:0,daily:0})};
}
