import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {openPostgresSupplyStore,supplyConfiguration} from '../server/supply-postgres.mjs';
const store=openPostgresSupplyStore(),db=new pg.Client(supplyConfiguration()),id='objective-test-'+randomUUID();
const catalogue={participants:[{id,kind:'am',name:'AM test',zone:'Z'}],zones:['Z']};
const entry={kind:'am',participantId:id,zone:'Z',month:'2026-10',quantity:100};
try{
 await db.connect();await store.objectiveSave({actor:'Test',entries:[entry]},catalogue);
 const row=(await store.objectiveList()).find(r=>r.participantId===id);assert.equal(row.quantity,100);
 await assert.rejects(store.objectiveSave({actor:'Test',entries:[entry]},catalogue),e=>e.status===409);
 const change={...row,quantity:120};
 const outcomes=await Promise.allSettled([1,2].map(()=>store.objectiveSave({actor:'Test',reason:'Révision',entries:[change]},catalogue)));
 assert.equal(outcomes.filter(r=>r.status==='fulfilled').length,1);
 await assert.rejects(store.objectiveSave({actor:'Test',entries:[{...entry,month:'2026-11'},{...entry,month:'2026-12',quantity:-1}]},catalogue));
 assert.equal((await store.objectiveList()).filter(r=>r.participantId===id).length,1);
 const latest=(await store.objectiveList()).find(r=>r.participantId===id);
 await store.objectiveDelete({actor:'Test',id:latest.id,version:latest.version,reason:'Test retrait'});
 assert.equal((await store.objectiveList()).some(r=>r.participantId===id),false);
 await store.objectiveSave({actor:'Test',entries:[entry]},catalogue);
 assert.equal((await store.objectiveHistory()).filter(r=>r.participantName==='AM test'&&r.zone==='Z').length>=4,true);
 catalogue.zones.push('Z2');
 await store.objectiveSave({actor:'Test',entries:[{...entry,quantity:101},{...entry,arrondissement:'B'},{...entry,zone:'Z2'}]},catalogue);
 assert.equal((await store.objectiveList()).filter(r=>r.participantId===id).length,4);
 await assert.rejects(store.objectiveSave({actor:'Test',entries:[{...entry,arrondissement:'B',cashTarget:9000}]},catalogue),e=>e.status===409);
 await assert.rejects(db.query('INSERT INTO supply.sales_objective(id,kind,participant_id,participant_name,zone,arrondissement,month,quantity,actor) VALUES($1,\'am\',$2,\'AM test\',\'Z\',\'B\',\'2026-10\',100,\'Test\')',[randomUUID(),id]),e=>e.code==='23505');
 console.log('Objectifs PostgreSQL : unicité, concurrence, rollback, historique et réactivation OK');
}finally{
 await db.query('DELETE FROM supply.sales_objective_history WHERE objective_id IN (SELECT id FROM supply.sales_objective WHERE participant_id=$1)',[id]);
 await db.query('DELETE FROM supply.sales_objective WHERE participant_id=$1',[id]);
 await db.end();await store.close();
}
