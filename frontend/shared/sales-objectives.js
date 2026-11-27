export const normalizeObjectiveName=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
export const objectiveIdentity=row=>JSON.stringify([row.month,row.agentId??row.participantId,String(row.zone??row.participant?.zone??'').trim(),String(row.arrondissement??'').trim(),Number(row.quantity)]);
export const objectiveMonth=value=>/^\d{4}-(0[1-9]|1[0-2])$/.test(String(value))&&Number(String(value).slice(0,4))>=2020&&Number(String(value).slice(0,4))<=2100;
// Sales history can predate the supported objective-entry years.
export const ledgerMonth=value=>/^\d{4}-(0[1-9]|1[0-2])$/.test(String(value))&&Number(String(value).slice(0,4))>=1900&&Number(String(value).slice(0,4))<=2100;
export const nextMonth=month=>{const [y,m]=month.split('-').map(Number);return `${m===12?y+1:y}-${String(m===12?1:m+1).padStart(2,'0')}`;};
export const monthEnd=month=>{const[y,m]=month.split('-').map(Number);return new Date(Date.UTC(y,m,0)).toISOString().slice(0,10);};
// One participant has one objective per zone and month. AM and DILE views overlap;
// they must never be added to produce a national sales total.
export function objectiveLedger(targets,sales,selectedMonth,todayMonth){
 if(!ledgerMonth(selectedMonth)||!ledgerMonth(todayMonth))throw new Error('INVALID_MONTH');
 const groups=new Map();
 for(const t of targets){const key=JSON.stringify([t.kind,t.participantId,t.zone]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(t);}
 const actual=new Map(sales.map(s=>[JSON.stringify([s.kind,s.participantId,s.zone,s.month]),Number(s.quantity)]));
 const output=[];
 for(const entries of groups.values()){
  const sorted=entries.toSorted((a,b)=>a.month.localeCompare(b.month)),first=sorted[0];
  if(first.month>selectedMonth)continue;
  const byMonth=new Map();
  for(const t of sorted){const old=byMonth.get(t.month);if(!old)byMonth.set(t.month,{...t,components:[t]});else{old.quantity+=Number(t.quantity);old.components.push(t);old.id=null;}}
  let carry=0;
  for(let month=first.month;month<=selectedMonth;month=nextMonth(month)){
   const t=byMonth.get(month),base=Number(t?.quantity||0),sold=actual.get(JSON.stringify([first.kind,first.participantId,first.zone,month]))||0;
   const future=month>todayMonth,report=future?null:carry,effective=future?null:base+carry,remainder=future?null:Math.max(0,effective-sold);
   const row={...first,...t,month,base,configured:Boolean(t)&&!t.trackingOnly,carry:report,effective,sold:future?0:sold,remaining:remainder,closed:month<todayMonth,attainment:effective?Math.round(sold/effective*1000)/10:null};
   if(month===selectedMonth)output.push(row);
   // No projected rollover from an unfinished month, nor credit for overachievement.
   carry=month<todayMonth?remainder:0;
  }
 }
 return output.sort((a,b)=>a.zone.localeCompare(b.zone,'fr')||a.participantName.localeCompare(b.participantName,'fr'));
}

export function matchObjectiveParticipant(name,kind,participants){
 const normalized=normalizeObjectiveName(name),pool=participants.filter(p=>p.kind===kind);
 const exact=pool.filter(p=>normalizeObjectiveName(p.name)===normalized);
 if(exact.length===1)return exact[0];
 const tokens=normalized.split(' ').filter(t=>t.length>1);
 const possible=tokens.length?pool.filter(p=>{const words=normalizeObjectiveName(p.name).split(' ');return tokens.every(t=>words.includes(t));}):[];
 return possible.length===1?possible[0]:null;
}
