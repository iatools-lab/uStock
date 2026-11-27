import test from 'node:test';
import assert from 'node:assert/strict';
import {objectiveNetwork} from '../server/queries/objective-network.mjs';
import {scopeObjectiveCatalogue,aggregateObjectiveSales} from '../server/queries/sales-objectives.mjs';
test('le rattachement AM explicite prime sur celui du DILE et le conflit reste visible',()=>{
 const agents=[{agent_number:'A',holderKind:'am'},{agent_number:'B',holderKind:'am'},{agent_number:'D',role:'DILE',amId:'B'},{agent_number:'S',declaredAmId:'A',dileId:'D'}];
 const c=objectiveNetwork({agents,decorate:r=>({...r,zone:'Z'})});assert.equal(c.byId.get('S').objectiveManagerId,'A');assert.equal(c.byId.get('S').managerHierarchyConflict,true);
 const rows=aggregateObjectiveSales([{holder_id:'S',month:'2026-10',quantity:2}],c);assert.equal(rows.find(r=>r.kind==='am').participantId,'A');assert.equal(rows.find(r=>r.kind==='dile').participantId,'D');
});
test('ventes agent → MBA → DILE → AM, sans double comptage des ventes personnelles',()=>{
 const agents=[{agent_number:'A',holderKind:'am',amId:'A'},{agent_number:'D',role:'DILE',amId:'A',zone:'Z'},{agent_number:'M',role:'MBA',dileId:'D'},{agent_number:'S',role:'BA+',mbaId:'M'}];
 const c=objectiveNetwork({agents,decorate:r=>({...r,zone:'Z'})});
 const rows=aggregateObjectiveSales([{holder_id:'S',month:'2026-10',quantity:10},{holder_id:'D',month:'2026-10',quantity:2}],c);
 assert.equal(rows.find(r=>r.kind==='dile').quantity,12);assert.equal(rows.find(r=>r.kind==='am').quantity,12);
});
test('l’historique ne choisit pas un DILE quand les liens sont contradictoires',()=>{
 const agents=[{agent_number:'D1',role:'DILE'},{agent_number:'D2',role:'DILE'},{agent_number:'S'}];
 const c=objectiveNetwork({agents},[{holder_id:'S',source_id:'D1',source_role:'DILE'},{holder_id:'S',source_id:'D2',source_role:'DILE'}]);
 assert.equal(c.byId.get('S').objectiveDileId,null);assert.equal(c.byId.get('S').objectiveNetworkAmbiguous,true);
 const scope=scopeObjectiveCatalogue({participants:[{kind:'am',id:'A',zone:'Z'},{kind:'am',id:'B',zone:'Z'},{kind:'dile',id:'D1',managerId:'A',zone:'Z'},{kind:'dile',id:'D2',managerId:'B',zone:'Z'}]},'A');
 assert.deepEqual(scope.participants.map(p=>p.id),['A','D1']);
});
