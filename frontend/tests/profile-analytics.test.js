import test from 'node:test';
import assert from 'node:assert/strict';
import {registerProfileAnalyticsRoutes} from '../server/profile-analytics-routes.mjs';
import {supplyOverview} from '../src/domain/supply-overview.js';
test('API par profil : mêmes calculs partagés, exports accessibles et vues limitées au profil',async()=>{
 const routes=new Map(),calls=[];registerProfileAnalyticsRoutes({middlewares:{use:(path,handler)=>routes.set(path,handler)}},{snapshot:async p=>{calls.push([...p]);return {view:p.get('view'),role:p.get('role')};},exportSales:async p=>({total:1,view:p.get('view')})});
 const request=async(path,role,query)=>{let output;const res={statusCode:200,setHeader(){},end(value){output=JSON.parse(value);}};await routes.get(path)({method:'GET',url:'?'+query,auth:{user:{role}}},res);return {status:res.statusCode,data:output};};
 assert.equal((await request('/api/commercial/stock','commercial','view=performance&zone=Zone+1')).status,200);
 assert.equal((await request('/api/supply-chain/stock','supply','view=forecast')).status,200);
 assert.equal((await request('/api/commercial/sales-export','commercial','view=analytics')).data.total,1);
 const sales=await request('/api/commercial/sales','commercial','startDate=2026-10-01&endDate=2026-10-31&status=DEFECTIVE');
 assert.equal(sales.status,200);assert.equal(sales.data.view,'overview');assert.equal(new URLSearchParams(calls.at(-1)).get('section'),'analysis');assert.equal(new URLSearchParams(calls.at(-1)).has('status'),false);
 assert.equal((await request('/api/commercial/sales','supply','')).status,403);
 for(const [path,role,query] of [['/api/supply-chain/stock','supply','view=performance'],['/api/commercial/stock','supply','view=map'],['/api/supply-chain/stock','am','view=stock'],['/api/commercial/stock','commercial','view=stock&adminExport=true'],['/api/commercial/stock','commercial','view=stock&scope=all']])assert.equal((await request(path,role,query)).status,403);
 assert.equal(new URLSearchParams(calls[0]).get('zone'),'Zone 1');assert.equal(new URLSearchParams(calls[0]).get('role'),'dg');
});
test('résumé supply : réservations par entrepôt, demandes non couvertes par produit et expéditions uniques',()=>{
 const data={catalogue:{products:[{id:'P',name:'Kit'}],stock:[{warehouseId:'W',productId:'P',quantity:10},{warehouseId:'V',productId:'P',quantity:5}]},reservations:[{warehouseId:'W',productId:'P',quantity:4}],requests:[{id:'R',status:'SHIPPED',managerName:'AM',shipment:{shippedAt:'2026-11-01'},lines:[{productId:'P',shipped:4}]},{id:'Q',status:'SUBMITTED',lines:[{productId:'P',requested:14}]}],shipments:[{id:'D',requestId:'R',status:'RECEIVED',recipientName:'AM',sentAt:'2026-11-01',receivedAt:'2026-11-02',lines:[{productId:'P',sent:4,received:3}]},{id:'F',status:'SHIPPED',sentAt:'2026-11-03',lines:[{productId:'P',sent:2}]}]};
 const result=supplyOverview(data);assert.equal(result.products[0].free,11);assert.equal(result.products[0].missing,3);assert.equal(result.deliveries.length,2);assert.equal(result.deliveries[0].received,null);assert.equal(result.deliveries[1].difference,1);
});
