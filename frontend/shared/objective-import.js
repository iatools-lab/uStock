import {objectiveMonth,normalizeObjectiveName,objectiveIdentity} from './sales-objectives.js';
export const objectiveImportHeaders=['Id de l’agent','Mois','Nombre de kit','Objectif de revenu'];
const monthNames=['JANVIER','FEVRIER','MARS','AVRIL','MAI','JUIN','JUILLET','AOUT','SEPTEMBRE','OCTOBRE','NOVEMBRE','DECEMBRE'];
export function parseWideObjectiveImport(table,participants,year=2026){
 if(!Number.isInteger(Number(year))||year<2020||year>2100)throw new Error('Année invalide.');
 const result=[];let columns=[],identified=false,zoneColumn=-1,arrondissementColumn=-1;const seen=new Set();
 for(let i=0;i<table.length;i++){
  const row=table[i];
  const months=row.map((v,index)=>{const m=monthNames.indexOf(normalizeObjectiveName(v));return m<0?null:{index,month:`${year}-${String(m+1).padStart(2,'0')}`};}).filter(Boolean);
  if(months.length){columns=months;continue;}
  if(normalizeObjectiveName(row[1])==='ID'){identified=true;zoneColumn=row.findIndex(v=>normalizeObjectiveName(v)==='ZONE');arrondissementColumn=row.findIndex(v=>normalizeObjectiveName(v)==='ARRONDISSEMENT');continue;}
  if(!identified||!columns.length||!String(row[1]??'').trim()||['TOTAL','REGION'].includes(normalizeObjectiveName(row[0])))continue;
  for(const col of columns){
   if(row[col.index]==null||row[col.index]==='')continue;
   const rawQuantity=row[col.index],rawCash=row[col.index+1];
   const round=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0?Math.round(value):value;
   const [entry]=parseObjectiveImport([objectiveImportHeaders,[row[1],col.month,round(rawQuantity),round(rawCash)]],participants);
   entry.sourceQuantity=typeof rawQuantity==='number'?rawQuantity:null;
   entry.rounded=typeof rawQuantity==='number'&&entry.quantity!==rawQuantity;
   entry.zone=String((zoneColumn>=0?row[zoneColumn]:entry.participant?.zone)||'').trim();
   entry.arrondissement=String((arrondissementColumn>=0?row[arrondissementColumn]:row[2])||entry.participant?.arrondissement||'').trim();
   entry.line=i+1;const key=objectiveIdentity(entry);
   if(seen.has(key))entry.error=[entry.error,'Doublon : mois, Id, zone, arrondissement et kits identiques'].filter(Boolean).join(' · ');seen.add(key);result.push(entry);
  }
 }
 if(!identified)throw new Error('Utilisez le modèle précédent avec la colonne Id à la place de Dile.');
 return result;
}
export function parseObjectiveImport(table,participants){
 const expected=['ID DE L AGENT','MOIS','NOMBRE DE KIT','OBJECTIF DE REVENU'];
 if(!table?.length||expected.some((h,i)=>normalizeObjectiveName(table[0][i])!==h))throw new Error('Colonnes attendues : Id de l’agent, Mois, Nombre de kit, Objectif de revenu.');
 const seen=new Set();
 return table.slice(1).filter(row=>row.some(v=>v!==null&&v!==undefined&&v!=='')).map((row,index)=>{
  const agentId=String(row[0]??'').trim(),matches=participants.filter(p=>p.id===agentId),p=matches.length===1?matches[0]:null;
  const month=row[1] instanceof Date?row[1].toISOString().slice(0,7):String(row[1]??'').trim();
  const quantity=row[2]==null||row[2]===''?NaN:Number(row[2]),cashTarget=row[3]==null||row[3]===''?null:Number(row[3]);
  const errors=[];
  if(!p)errors.push('Identifiant inconnu ou ambigu');else if(!p.zone)errors.push('Zone de l’agent manquante');
  if(!objectiveMonth(month))errors.push('Mois attendu au format AAAA-MM');
  if(!Number.isSafeInteger(quantity)||quantity<0||quantity>1000000)errors.push('Nombre de kits entier, entre 0 et 1 000 000');
  if(cashTarget!==null&&(!Number.isSafeInteger(cashTarget)||cashTarget<0||cashTarget>1e12))errors.push('Revenu invalide');
  const entry={line:index+2,agentId,month,quantity,cashTarget,participant:p,zone:p?.zone||'',arrondissement:p?.arrondissement||''};
  const key=objectiveIdentity(entry);if(seen.has(key))errors.push('Objectif en double');seen.add(key);
  return {...entry,error:errors.join(' · ')};
 });
}
