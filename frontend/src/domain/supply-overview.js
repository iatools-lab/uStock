export function supplyOverview(data){
 const catalogue=data.catalogue||{},products=new Map((catalogue.products||[]).map(p=>[p.id,{id:p.id,label:p.name,stock:0,reserved:0,free:0,requested:0,approved:0}]));
 const product=(id,name)=>{if(!products.has(id))products.set(id,{id,label:name||id,stock:0,reserved:0,free:0,requested:0,approved:0});return products.get(id);};
 const stocks=new Map(),reserved=new Map();
 const key=s=>JSON.stringify([s.warehouseId,s.productId]);
 for(const s of catalogue.stock||[]){const p=product(s.productId,s.productName);p.stock+=Number(s.quantity||0);const id=key(s),cell=stocks.get(id)||{productId:s.productId,quantity:0};cell.quantity+=Number(s.quantity||0);stocks.set(id,cell);}
 for(const s of data.reservations||[]){const p=product(s.productId,s.productName);p.reserved+=Number(s.quantity||0);reserved.set(key(s),(reserved.get(key(s))||0)+Number(s.quantity||0));}
 for(const [id,s] of stocks)product(s.productId).free+=Math.max(0,s.quantity-(reserved.get(id)||0));
 for(const r of data.requests||[])for(const l of r.lines||[]){const p=product(l.productId,l.productName);if(r.status==='SUBMITTED')p.requested+=Number(l.requested||0);if(['APPROVED','PREPARED'].includes(r.status))p.approved+=Number(l.approved||0);}
 for(const p of products.values())p.missing=Math.max(0,p.requested-p.free);
 const shipments=new Map();
 for(const r of data.requests||[])if(r.shipment?.shippedAt)shipments.set('request:'+r.id,{id:r.id,requestId:r.id,recipientName:r.managerName,sentAt:r.shipment.shippedAt,status:r.status,receivedAt:r.shipment.receivedAt,lines:(r.lines||[]).map(l=>({...l,sent:l.shipped}))});
 for(const s of data.shipments||[])shipments.set(s.requestId?'request:'+s.requestId:'direct:'+s.id,s);
 const deliveries=[...shipments.values()].map(s=>({...s,sent:(s.lines||[]).reduce((n,l)=>n+Number(l.sent||0),0),received:s.receivedAt?(s.lines||[]).reduce((n,l)=>n+Number(l.received||0),0):null,difference:s.receivedAt?(s.lines||[]).reduce((n,l)=>n+Math.abs(Number(l.sent||0)-Number(l.received||0)),0):null})).sort((a,b)=>String(b.sentAt).localeCompare(String(a.sentAt)));
 return {products:[...products.values()].filter(p=>p.stock||p.reserved||p.requested||p.approved).sort((a,b)=>b.missing-a.missing||b.requested-a.requested),deliveries};
}
