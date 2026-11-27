import {objectiveNetwork} from './objective-network.mjs';
import { randomUUID } from 'node:crypto';
import { SupplyError } from '../supply-store.mjs';
import { objectiveMonth, objectiveIdentity } from '../../shared/sales-objectives.js';
import { loadStockContext } from './territory-context.mjs';
import { queryContractSales } from './contract-sales.mjs';
export function scopeObjectiveCatalogue(catalogue,managerId){
 if(!managerId)return catalogue;
 const participants=catalogue.participants.filter(p=>(p.kind==='dile'&&p.managerId===managerId)||(p.kind==='am'&&p.id===managerId));
 return {participants,zones:[...new Set(participants.map(p=>p.zone).filter(Boolean))]};
}

export async function loadObjectiveContext(client,asOfDate,profiles=[]){
 const context=await loadStockContext(client,asOfDate,profiles);
 // A kit transfer is not evidence of a staff reporting relationship.
 return objectiveNetwork(context);
}
export async function queryObjectiveParticipants(client,asOfDate,providedContext){
 const context=providedContext||await loadObjectiveContext(client,asOfDate);
 const participants=context.agents.filter(a=>a.holderKind==='am'||context.diles.has(a.agent_number)).map(a=>({id:a.agent_number,name:a.agent_name||a.agent_number,kind:a.holderKind==='am'?'am':'dile',zone:a.zone||'',region:a.region||'',arrondissement:a.arrondissement||''})).filter(p=>p.id);
 for(const participant of participants)participant.managerId=context.byId.get(participant.id)?.objectiveManagerId||null;
 return {participants,zones:[...new Set(context.agents.map(a=>a.zone).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr'))};
}
export function aggregateObjectiveSales(rows,context){
 const groups=new Map();
 for(const row of rows){const decorated=context.decorate(row),agent=context.byId.get(row.holder_id),dileId=agent?.objectiveDileId||agent?.dileId||(String(agent?.role||'').trim().toUpperCase()==='DILE'?row.holder_id:null);
  const parent=context.byId.get(dileId);
  for(const[kind,id] of [['am',agent?.objectiveManagerId||parent?.amId||decorated.amId],['dile',dileId]]){
   if(!id)continue;const zone=context.byId.get(id)?.zone||decorated.zone;if(!zone)continue;
   const key=JSON.stringify([kind,id,zone,row.month]);if(!groups.has(key))groups.set(key,{kind,participantId:id,zone,month:row.month,quantity:0});groups.get(key).quantity+=Number(row.quantity||0);
  }
 }
 return [...groups.values()];
}
export async function queryObjectiveSales(client,{selection,start,end,context:providedContext}){
 const context=providedContext||await loadObjectiveContext(client,end);
 const rows=await queryContractSales(client,{selection,start,end,granularity:'month'});
 return aggregateObjectiveSales(rows,context);
}
export function salesObjectiveRepository(client){
 const q=async(sql,args=[])=>(await client.query(sql,args)).rows;
 async function list(){return q(`SELECT id,kind,participant_id AS "participantId",participant_name AS "participantName",zone,arrondissement,month,quantity,cash_target::float8 AS "cashTarget",source,source_quantity::float8 AS "sourceQuantity",version,actor,updated_at AS "updatedAt" FROM supply.sales_objective WHERE active ORDER BY month,zone,kind,participant_name`);}
 return {
  objectiveList:list,
  objectiveHistory:()=>q(`SELECT o.kind,o.participant_id AS "participantId",o.participant_name AS "participantName",o.zone,o.month,h.action,h.actor,h.old_quantity AS "oldQuantity",h.new_quantity AS "newQuantity",h.reason,h.created_at AS "createdAt" FROM supply.sales_objective_history h JOIN supply.sales_objective o ON o.id=h.objective_id ORDER BY h.id DESC LIMIT 500`),
  async objectiveSave(body,catalogue){
   const actor=String(body.actor||'').trim();if(!actor)throw new SupplyError('Auteur requis.');
   if(!Array.isArray(body.entries)||!body.entries.length||body.entries.length>1000)throw new SupplyError('Sélectionnez de 1 à 1 000 objectifs.');
   const seen=new Set(),saved=[];
   for(const entry of body.entries){
    const participant=catalogue.participants.find(p=>p.id===entry.participantId&&p.kind===entry.kind);
    if(!participant||!catalogue.zones.includes(entry.zone))throw new SupplyError('Vérifiez le participant et sa zone de rattachement.');
    if(!objectiveMonth(entry.month)||!Number.isSafeInteger(entry.quantity)||entry.quantity<0||entry.quantity>1000000)throw new SupplyError('Le mois et la quantité entière sont obligatoires.');
    const cash=entry.cashTarget==null||entry.cashTarget===''?null:Number(entry.cashTarget);
    if(cash!==null&&(!Number.isSafeInteger(cash)||cash<0||cash>1e12))throw new SupplyError('Objectif de revenu invalide.');
    entry.arrondissement=String(entry.arrondissement||'').trim();
    if(entry.arrondissement.length>200)throw new SupplyError('Arrondissement trop long.');
    const key=objectiveIdentity(entry);if(seen.has(key))throw new SupplyError('Doublon : mois, Id, zone, arrondissement et kits identiques.');seen.add(key);
    const [duplicate]=await q('SELECT * FROM supply.sales_objective WHERE participant_id=$1 AND zone=$2 AND month=$3 AND arrondissement=$4 AND quantity=$5 AND active FOR UPDATE',[entry.participantId,entry.zone,entry.month,entry.arrondissement,entry.quantity]);
    if(duplicate&&duplicate.id!==entry.id)throw new SupplyError('Cet objectif existe déjà avec les cinq mêmes valeurs.',409);
    const [existing]=entry.id?await q('SELECT * FROM supply.sales_objective WHERE id=$1 AND active FOR UPDATE',[entry.id]):[];
    if(existing&&(existing.participant_id!==entry.participantId||existing.kind!==entry.kind))throw new SupplyError('Le participant ne peut pas être modifié.',409);
    if(existing?.active&&(entry.version!==existing.version||entry.id!==existing.id))throw new SupplyError('Cet objectif existe ou a changé. Actualisez avant de le modifier.',409);
    if(existing?.active&&!String(body.reason||'').trim())throw new SupplyError('Précisez le motif de modification.');
    if(!existing&&(entry.id||entry.version))throw new SupplyError('Objectif introuvable. Actualisez.',409);
    const id=existing?.id||randomUUID(),source=String(entry.source||'Saisie manuelle').slice(0,200),raw=entry.sourceQuantity==null?null:Number(entry.sourceQuantity);
    if(raw!==null&&(!Number.isFinite(raw)||raw<0||raw>1e9))throw new SupplyError('Valeur du fichier invalide.');
    if(existing)await q('UPDATE supply.sales_objective SET participant_name=$1,quantity=$2,cash_target=$3,source=$4,source_quantity=$5,actor=$6,version=version+1,active=true,arrondissement=$8,updated_at=now() WHERE id=$7',[participant.name,entry.quantity,cash,source,raw,actor,id,entry.arrondissement]);
    else await q('INSERT INTO supply.sales_objective(id,kind,participant_id,participant_name,zone,month,quantity,cash_target,source,source_quantity,actor,arrondissement) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',[id,entry.kind,participant.id,participant.name,entry.zone,entry.month,entry.quantity,cash,source,raw,actor,entry.arrondissement]);
    await q('INSERT INTO supply.sales_objective_history(objective_id,action,actor,old_quantity,new_quantity,reason) VALUES($1,$2,$3,$4,$5,$6)',[id,existing?'UPDATED':'CREATED',actor,existing?.quantity??null,entry.quantity,String(body.reason||'').slice(0,1000)]);saved.push(id);
   }
   return {saved:saved.length};
  },
  async objectiveDelete(body){
   const reason=String(body.reason||'').trim();if(!reason)throw new SupplyError('Précisez la raison du retrait.');
   const [o]=await q('UPDATE supply.sales_objective SET active=false,version=version+1,actor=$1,updated_at=now() WHERE id=$2 AND version=$3 AND active RETURNING *',[body.actor,body.id,body.version]);
   if(!o)throw new SupplyError('Cet objectif a changé. Actualisez.',409);
   await q("INSERT INTO supply.sales_objective_history(objective_id,action,actor,old_quantity,reason) VALUES($1,'DELETED',$2,$3,$4)",[o.id,body.actor,o.quantity,reason.slice(0,1000)]);return {deleted:true};
  }
 };
}
