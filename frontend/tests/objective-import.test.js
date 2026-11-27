import test from 'node:test';
import assert from 'node:assert/strict';
import {parseObjectiveImport,objectiveImportHeaders} from '../shared/objective-import.js';
const participants=[{id:'001',kind:'dile',name:'Agent test',zone:'Zone 1'}];
test('import objectifs : identification exacte et quatre colonnes',()=>{
 const [row]=parseObjectiveImport([objectiveImportHeaders,['001','2026-10',120,500000]],participants);
 assert.equal(row.error,'');assert.equal(row.participant.kind,'dile');assert.equal(row.participant.zone,'Zone 1');assert.equal(row.cashTarget,500000);
});
test('import objectifs : inconnus, doublons et valeurs invalides bloqués',()=>{
 const rows=parseObjectiveImport([objectiveImportHeaders,['001','2026-10',10,null],['001','2026-10',20,null],['inconnu','octobre',-1,-100],['001','2026-10',10,null]],participants);
 assert.equal(rows[0].cashTarget,null);assert.equal(rows[1].error,'');assert.match(rows[3].error,/double/);assert.match(rows[2].error,/inconnu/);assert.match(rows[2].error,/Mois/);
 assert.throws(()=>parseObjectiveImport([['Autre']],participants));
});
