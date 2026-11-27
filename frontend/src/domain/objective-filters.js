export function filterObjectiveRows(rows,participants,{kind,month='',zone='',amId='',dileId='',search=''}){
 const byId=new Map(participants.map(p=>[`${p.kind}:${p.id}`,p]));const text=search.trim().toLocaleLowerCase('fr');
 return rows.filter(r=>{
  const p=byId.get(`${r.kind}:${r.participantId}`);
  const manager=r.kind==='am'?r.participantId:p?.managerId;
  return r.kind===kind&&(!month||r.month===month)&&(!zone||r.zone===zone)&&(!amId||manager===amId)&&(!dileId||r.kind==='dile'&&r.participantId===dileId)&&`${r.participantName} ${r.participantId} ${r.zone} ${r.actor||''}`.toLocaleLowerCase('fr').includes(text);
 });
}
