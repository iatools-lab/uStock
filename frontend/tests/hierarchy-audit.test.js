import test from 'node:test';
import assert from 'node:assert/strict';
import {hierarchyAudit} from '../server/queries/hierarchy-audit.mjs';
import {supplyEstimates} from '../server/queries/supply-catalogue.mjs';
test('contrôle hiérarchie : zone différente signalée sans modifier le réseau, supérieur inconnu et ambiguïté',()=>{
 const agents=[{agent_number:'A',agent_name:'AM',holderKind:'am',zone:'Z1',objectiveManagerId:'A'},{agent_number:'S',agent_name:'Agent',zone:'Z2',objectiveManagerId:'A',dileId:'missing',objectiveNetworkAmbiguous:true}];
 const rows=hierarchyAudit({agents,byId:new Map(agents.map(a=>[a.agent_number,a]))});
 assert.equal(rows[0].issues.length,0);assert.ok(rows[1].issues.includes('DILE introuvable'));assert.ok(rows[1].issues.includes('Rattachement DILE ambigu'));assert.equal(agents[1].zone,'Z2');
});
test('besoins opérationnels : 60 jours sécurité incluse et objectifs augmentent le besoin',()=>{
 const analysis={window:{days:30,start:'2026-10-01',end:'2026-10-31'},months:['2026-10'],rows:[{month:'2026-10',status:'DEPLOYED',product:'P',productName:'Kit',amId:'A',zone:'Z',quantity:30},{month:'2026-10',status:'INSTOCK',product:'P',productName:'Kit',amId:'A',zone:'Z',quantity:10}]};
 const baseline=supplyEstimates(analysis,[{id:'A',name:'AM'}]);assert.equal(baseline.estimation.horizonDays,60);assert.equal(baseline.estimates[0].estimatedNeed,50);
 const adjusted=supplyEstimates(analysis,[{id:'A',name:'AM'}],{applicable:true,rows:[{amId:'A',zone:'Z',forecastDemand:100}]});assert.equal(adjusted.estimates[0].estimatedNeed,90);assert.equal(adjusted.estimation.objectivesIncluded,true);assert.equal(adjusted.estimates[0].historicalNeed,50);
});
