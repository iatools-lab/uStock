export function operationalKpiMix(data,role,page,index){
 const requests=data.requests||[],catalogue=data.catalogue||{},shipments=data.shipments||[];
 const at=(...states)=>requests.filter(r=>states.includes(r.status));
 const request=(states,field)=>({records:at(...states).flatMap(r=>r.lines||[]),field});
 const direct=shipments.filter(s=>!s.requestId),transit=()=>({records:[...at('SHIPPED').flatMap(r=>(r.lines||[]).map(l=>({...l,quantity:l.shipped}))),...direct.filter(s=>s.status==='SHIPPED').flatMap(r=>(r.lines||[]).map(l=>({...l,quantity:l.sent})))],field:'quantity'});
 const free=()=>({records:(catalogue.stock||[]).map(r=>({...r,quantity:Math.max(0,r.quantity-(data.reservations||[]).filter(x=>x.productId===r.productId&&x.warehouseId===r.warehouseId).reduce((s,x)=>s+x.quantity,0))})),field:'quantity'});
 const needs=()=>({records:catalogue.estimates||[],field:'estimatedNeed'});
 const available=()=>({records:data.holders||[],field:'instock'});
 const sales=()=>({records:(data.analysis?.rows||[]).filter(r=>r.status==='DEPLOYED'),field:'quantity'});
 let result;
 if(page==='livraisons')result=index<2?transit():{records:[...at(...(index===3?['DISPUTED']:['RECEIVED','DISPUTED','RESOLVED'])).flatMap(r=>r.lines||[]).map(l=>({...l,quantity:l.received})),...direct.filter(s=>index===3?s.status==='DISPUTED':s.status!=='SHIPPED').flatMap(s=>s.lines||[]).map(l=>({...l,quantity:l.received}))],field:'quantity'};
 else if(role==='am'){
  if(page==='besoins')result=[()=>request(['PROPOSED'],'requested'),()=>request(['SUBMITTED'],'requested'),()=>request(['APPROVED'],'approved'),needs][index]();
  else if(page==='activite')result=index<2?sales():available();
  else if(page==='dashboard')result=[available,sales,()=>request(['PROPOSED','SUBMITTED'],'requested'),transit][index]();
  else result=index===2?needs():available();
 }else if(role==='commercial'){
  if(page==='dashboard')result=[()=>request(['PROPOSED'],'requested'),()=>request(['SUBMITTED'],'requested'),needs,()=>request(['SHIPPED'],'shipped')][index]();
  else result=[()=>request(['PROPOSED'],'requested'),()=>request(['PROPOSED'],'requested'),()=>request(['SUBMITTED'],'requested'),()=>request(['REJECTED'],'requested')][index]();
 }else if(page==='stock')result=index===1?{records:data.reservations||[],field:'quantity'}:index===2?free():{records:catalogue.stock||[],field:'quantity'};
 else if(page==='dashboard')result=[free,()=>request(['SUBMITTED'],'requested'),()=>request(['APPROVED'],'approved'),transit][index]();
 else if(page==='preparation')result=[()=>request(['APPROVED'],'approved'),()=>request(['APPROVED'],'approved'),()=>request(['PREPARED'],'prepared'),transit][index]();
 else if(page==='plan')result=index===0?{records:at('SUBMITTED','APPROVED','PREPARED').flatMap(r=>r.lines||[]).map(l=>({...l,quantity:Math.max(0,l.requested-l.approved)})),field:'quantity'}:{records:(data.inbounds||[]).filter(r=>r.status===(index===3?'ARRIVED':'PLANNED')),field:'quantity'};
 else result=[()=>request(['SUBMITTED'],'requested'),()=>request(['SUBMITTED'],'requested'),()=>request(['APPROVED'],'approved'),()=>request(['REJECTED'],'requested')][index]();
 return productQuantities(result.records,result.field,catalogue.products);
}
export function productQuantities(records,field,products=[]){const names=new Map((products||[]).map(p=>[p.id,p.name]));const groups=new Map();for(const r of records){const id=r.productId||r.productReference||r.product||'__unknown__';const p=groups.get(id)||{id,name:r.productName||names.get(id)||id,quantity:0};p.quantity+=Number(r[field]||0);groups.set(id,p);}return [...groups.values()].filter(p=>p.quantity>0);}
