export function commercialNetworks(rows,estimates,{amId='',search=''}={}){
 const groups=new Map();
 for(const r of rows.filter(r=>r.kind==='am'&&(!amId||r.participantId===amId))){
  const id=r.participantId;if(!groups.has(id))groups.set(id,{id,label:r.participantName,zones:new Set(),target:0,sold:0,monthSold:0,remaining:0});
  const g=groups.get(id);if(r.zone)g.zones.add(r.zone);g.target+=Number(r.effective||0);g.sold+=Number(r.sold||0);g.monthSold+=Number(r.monthSold??r.sold??0);g.remaining+=Number(r.remaining||0);
 }
 return [...groups.values()].map(r=>{
  const e=estimates.filter(e=>e.managerId===r.id),stock=e.length?e.reduce((n,e)=>n+Number(e.stock||0),0):null,need=e.length?e.reduce((n,e)=>n+Number(e.estimatedNeed||0),0):null;
  return {...r,zones:[...r.zones].join(', '),stock,need,rate:r.target?Math.round(100*r.monthSold/r.target):null};
 }).filter(r=>[r.id,r.label,r.zones].join(' ').toLocaleLowerCase('fr').includes(search.trim().toLocaleLowerCase('fr'))).sort((a,b)=>b.remaining-a.remaining||b.sold-a.sold);
}
