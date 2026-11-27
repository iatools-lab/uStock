import test from 'node:test';
import assert from 'node:assert/strict';
import {objectivesDemo} from './fixtures/objectives-demo.js';
test('illustration objectifs : totaux équipe cohérents, reports et profils séparés',()=>{
 const am=objectivesDemo(true),commercial=objectivesDemo(false);
 assert.ok(am.participants.every(p=>p.kind==='dile'));
 assert.ok(commercial.participants.some(p=>p.kind==='am'));
 assert.ok(am.rows.some(r=>r.carry>0));
 assert.ok(am.rows.some(r=>r.attainment>=100));
 for(const r of am.rows){assert.equal(r.sold,r.ownSales+r.teamSales);assert.equal(r.effective,r.base+r.carry);}
 assert.deepEqual(objectivesDemo(true),am);
});
