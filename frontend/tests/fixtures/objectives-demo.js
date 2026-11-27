import {objectiveLedger} from '../../shared/sales-objectives.js';
export function objectivesDemo(readOnly=false){
 const months=['2026-08','2026-09','2026-10','2026-11'];
 const participants=Array.from({length:readOnly?4:12},(_,i)=>({id:`DEMO-${i}`,name:readOnly?`DILE Exemple ${i+1}`:i<4?`AM Exemple ${i+1}`:`DILE Exemple ${i-3}`,kind:readOnly||i>=4?'dile':'am',zone:readOnly?'Zone exemple':`Zone ${i%4+1}`}));
 const targets=participants.flatMap((p,i)=>months.map((month,m)=>({...p,participantId:p.id,participantName:p.name,id:`${p.id}-${month}`,month,quantity:80+i*7+m*10,version:1})));
 const sales=targets.map((t,i)=>({...t,quantity:Math.round(t.quantity*[.65,1.15,.9,.55,1.25][i%5])}));
 const rows=months.flatMap(month=>objectiveLedger(targets,sales,month,'2026-11')).map(r=>({...r,ownSales:Math.round(r.sold*.25),teamSales:r.sold-Math.round(r.sold*.25)}));
 return {participants,zones:[...new Set(participants.map(p=>p.zone))],targets,rows,history:[],today:'2026-11-25',source:'Données fictives de démonstration',selectionRevision:'DEMO'};
}
