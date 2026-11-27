import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openSelectionStore} from '../server/analysis-selection.mjs';
import {validateAgentProfile,applyAgentProfiles} from '../server/queries/agent-profiles.mjs';
import {objectiveNetwork} from '../server/queries/objective-network.mjs';
const rows=[{id:'A',role:'AREA MANAGER',am:'A'},{id:'B',role:'AREA MANAGER',am:'B'},{id:'D',role:'DILE',am:'B'},{id:'S',role:'BA+',dile:'D',am:'A'}];
const profile={name:'Agent corrigé',role:'BA+',zone:'Zone 2',region:'Centre',department:'',arrondissement:'',mba:'',dile:'D',am:'B'};
test('correction agent persistante, contrôle de révision et retour à la source sans modifier les exclusions',()=>{
 const directory=mkdtempSync(join(tmpdir(),'ustock-agent-')),path=join(directory,'selection.sqlite');let store=openSelectionStore(path);
 try{
  store.save({kind:'product',keys:['P'],included:false});
  store.saveAgent({id:'S',profile,revision:1,actor:'Admin'});store.close();store=openSelectionStore(path);
  assert.equal(store.agents()[0].name,profile.name);assert.equal(store.read().revision,2);assert.equal(store.read().rules.length,1);
  assert.throws(()=>store.saveAgent({id:'S',profile:null,revision:1}),/STALE/);assert.equal(store.agents().length,1);
  store.saveAgent({id:'S',profile:null,revision:2});assert.deepEqual(store.agents(),[]);assert.equal(store.read().rules.length,1);
 }finally{store.close();rmSync(directory,{recursive:true,force:true});}
});
test('parents inconnus, mauvais rôles et cycles refusés ; AM lui-même accepté',()=>{
 assert.deepEqual(validateAgentProfile({id:'S',revision:0,profile},rows),profile);
 assert.throws(()=>validateAgentProfile({id:'S',revision:0,profile:{...profile,am:'D'}},rows),/PARENT_ROLE/);
 assert.throws(()=>validateAgentProfile({id:'S',revision:0,profile:{...profile,dile:'missing'}},rows),/PARENT/);
 assert.throws(()=>validateAgentProfile({id:'S',revision:0,profile},[...rows.filter(r=>r.id!=='D'),{id:'D',role:'DILE',mba:'S'}]),/CYCLE/);
 assert.equal(validateAgentProfile({id:'A',revision:0,profile:{...profile,role:'AREA MANAGER',dile:'',am:'A'}},rows).am,'A');
});
test('la correction remplace le rattachement et le réseau supervisé sans dupliquer un agent',()=>{
 const agents=rows.map(r=>({agent_number:r.id,role:r.role,declaredAmId:r.am,dileId:r.dile}));
 applyAgentProfiles(agents,[{id:'S',...profile}],()=>({holderKind:'agent'}));
 const context=objectiveNetwork({agents}),agent=context.byId.get('S');
 assert.equal(agents.length,4);assert.equal(agent.objectiveManagerId,'B');assert.equal(agent.objectiveDileId,'D');assert.equal(agent.zone,'Zone 2');assert.equal(agent.profileEdited,true);assert.ok(agent.supervisorIds.includes('B'));assert.ok(!agent.supervisorIds.includes('A'));
});
