import test from 'node:test';
import assert from 'node:assert/strict';
import {parseWideObjectiveImport} from '../shared/objective-import.js';
test('format initial : Id remplace Dile, chaque couple volume/revenu conserve son mois',()=>{
 const table=[['Plan 2026'],[null,null,null,null,null,null,'Août',null,'Septembre'],['Région','Id','Couverture',null,null,null,'Volume','Revenu','Volume','Revenu'],['Centre','A','Bastos',null,null,null,100,500000,120,600000]];
 const rows=parseWideObjectiveImport(table,[{id:'A',name:'Alice',kind:'am',zone:'Zone 1'}]);
 assert.deepEqual(rows.map(r=>[r.month,r.quantity,r.cashTarget]),[['2026-08',100,500000],['2026-09',120,600000]]);
 assert.equal(rows[0].participant.name,'Alice');assert.equal(rows[0].error,'');
 assert.throws(()=>parseWideObjectiveImport([['Région','Dile']],[]),/Id/);
});
test('les décimales masquées des formules Excel deviennent des objectifs entiers traçables',()=>{
 const rows=parseWideObjectiveImport([[null,null,null,null,null,null,'Août'],['Région','Id'],['Centre','A',null,null,null,null,252.84,12345.67]],[{id:'A',name:'Alice',kind:'am',zone:'Z'}]);
 assert.equal(rows[0].quantity,253);assert.equal(rows[0].cashTarget,12346);assert.equal(rows[0].sourceQuantity,252.84);assert.equal(rows[0].rounded,true);assert.equal(rows[0].error,'');
});
test('seuls les cinq champs identiques constituent un doublon dans le fichier',()=>{
 const rows=parseWideObjectiveImport([[null,null,null,null,null,null,'Août'],['Région','Id','Arrondissement'],['Centre','A','Bastos',null,null,null,100],['Centre','A','Mfoundi',null,null,null,100],['Centre','A','Bastos',null,null,null,101],['Centre','A','Bastos',null,null,null,100]],[{id:'A',name:'Alice',kind:'am',zone:'Z'}]);
 assert.equal(rows[0].error,'');assert.equal(rows[1].error,'');assert.equal(rows[2].error,'');assert.match(rows[3].error,/Doublon/);
});
