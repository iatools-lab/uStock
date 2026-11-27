import test from 'node:test';
import assert from 'node:assert/strict';
import {objectiveNetwork} from '../server/queries/objective-network.mjs';
import {matchesGroup,territoryPlace} from '../server/queries/stock-query.mjs';
import {parseAgentAssignments} from '../server/queries/territories.mjs';
test('stock supervisé : AM/DILE/MBA incluent leurs agents, chaque ligne a un seul groupe',()=>{
 const agents=[{agent_number:'A',agent_name:'AM',holderKind:'am',amId:'A'},{agent_number:'D',agent_name:'DILE',role:'DILE',declaredAmId:'A'},{agent_number:'M',agent_name:'MBA',role:'MBA',dileId:'D'},{agent_number:'S',agent_name:'Agent',mbaId:'M'}];
 const context=objectiveNetwork({agents});
 const rows=[['D',3],['M',4],['S',5]].map(([id,quantity])=>({...context.byId.get(id),holderId:id,holderName:id,quantity}));
 for(const id of ['D','A'])assert.equal(rows.filter(r=>matchesGroup(r,new URLSearchParams({holderId:id}))).reduce((s,r)=>s+r.quantity,0),12);
 assert.equal(rows.filter(r=>matchesGroup(r,new URLSearchParams({holderId:'M'}))).reduce((s,r)=>s+r.quantity,0),9);
 assert.deepEqual([...new Set(rows.map(r=>territoryPlace(r,'holderId',context.byId).key))],['D']);
 assert.equal(rows.reduce((s,r)=>s+r.quantity,0),12);
});
test('hiérarchie complète conservée avec priorité aux compléments V3 explicites',()=>{
 const book=[{sheet:'Agents_uniformises',data:[['Agent Number'],['S','Agent','BA']]},{sheet:'Informations_complementaires',data:[['Agent Number'],['S',null,null,'M','D2','A2']]}];
 const full=[{sheet:'Hierarchie',data:[['Agent Number'],['S','Agent','BA','M','D1','A1'],['X','Autre','BA','M','D1','A1']]}];
 const result=parseAgentAssignments(book,[],full);assert.equal(result.get('S').dileId,'D2');assert.equal(result.get('S').managerId,'A2');assert.equal(result.get('X').dileId,'D1');
});
