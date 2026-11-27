import test from 'node:test';
import assert from 'node:assert/strict';
import {operationalKpiMix} from '../src/domain/operational-kpi-mix.js';
test('chaque KPI demandes conserve ses statuts et ses quantités de produits',()=>{
 const data={catalogue:{products:[{id:'P',name:'Kit'}],estimates:[],stock:[{productId:'P',warehouseId:'W',quantity:20}]},reservations:[{productId:'P',warehouseId:'W',quantity:5}],requests:[{status:'SUBMITTED',lines:[{productId:'P',requested:7}]},{status:'APPROVED',lines:[{productId:'P',approved:3}]},{status:'REJECTED',lines:[{productId:'P',requested:2}]}]};
 assert.equal(operationalKpiMix(data,'supply','',0)[0].quantity,7);
 assert.equal(operationalKpiMix(data,'supply','',2)[0].quantity,3);
 assert.equal(operationalKpiMix(data,'commercial','',3)[0].quantity,2);
 assert.equal(operationalKpiMix(data,'supply','dashboard',0)[0].quantity,15);
});
