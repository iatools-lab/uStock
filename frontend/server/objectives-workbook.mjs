import readXlsxFile from 'read-excel-file/node';
import { fileURLToPath } from 'node:url';
import { matchObjectiveParticipant,normalizeObjectiveName } from '../shared/sales-objectives.js';
const file=new URL('./OBJECTIFS 2026 AM & DILES S2.xlsx',import.meta.url);
const months={JANVIER:'01',FEVRIER:'02',MARS:'03',AVRIL:'04',MAI:'05',JUIN:'06',JUILLET:'07',AOUT:'08',SEPTEMBRE:'09',OCTOBRE:'10',NOVEMBRE:'11',DECEMBRE:'12'};
export function parseObjectivesWorkbook(rows,sheet,participants=[]){
 const result=[];let columns=[],section='';
 for(let i=0;i<rows.length;i++){
  const row=rows[i],header=row.map(v=>months[normalizeObjectiveName(v)]||null);
  if(header.some(Boolean)){columns=header.map((m,index)=>m?{month:`2026-${m}`,index}:null).filter(Boolean);section='';continue;}
  const region=String(row[0]||'').trim(),name=String(row[1]||'').trim();
  if(!columns.length||!name||!region||['REGION','TOTAL'].includes(normalizeObjectiveName(region)))continue;
  if(!columns.some(c=>typeof row[c.index]==='number'&&Number.isFinite(row[c.index])))continue;
  const group=normalizeObjectiveName(region).replace('EXTREME NORD','EXT NORD');
  const kind=section!==group?'am':'dile';section=group;
  const participant=matchObjectiveParticipant(name,kind,participants);
  const cells=columns.filter(c=>typeof row[c.index]==='number'&&row[c.index]>=0&&Number.isFinite(row[c.index])).map(c=>({month:c.month,rawQuantity:row[c.index],quantity:Math.round(row[c.index]),cashTarget:typeof row[c.index+1]==='number'&&row[c.index+1]>=0?Math.round(row[c.index+1]):null}));
  result.push({key:`${sheet}:${i+1}`,sheet,row:i+1,kind,sourceName:name,sourceRegion:region,coverage:String(row[2]||''),share:typeof row[3]==='number'?row[3]:null,participantId:participant?.id||'',participantName:participant?.name||'',zone:participant?.zone||'',cells});
 }
 return result;
}
let cached;
export async function objectivesWorkbook(participants){
 if(!cached)cached=readXlsxFile(fileURLToPath(file)).then(book=>book.filter(s=>['OBJ GLOBAL','DEPOREX'].includes(s.sheet)).map(s=>({sheet:s.sheet,rows:s.data}))).catch(e=>{cached=null;throw e;});
 return {fileName:'OBJECTIFS 2026 AM & DILES S2.xlsx',sheets:(await cached).map(({sheet,rows})=>({name:sheet,rows:parseObjectivesWorkbook(rows,sheet,participants)})),warnings:["Les volumes décimaux sont arrondis à l’unité la plus proche, modifiable avant validation.","Les deux feuilles sont des versions distinctes : ne les additionnez pas. OBJ GLOBAL couvre août à décembre ; DEPOREX détaille Adamaoua.","Les cellules en erreur et les totaux Excel ne sont pas importés. Les objectifs AM et DILE se suivent séparément."]};
}
