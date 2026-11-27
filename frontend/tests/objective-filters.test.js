import test from 'node:test';
import assert from 'node:assert/strict';
import {filterObjectiveRows} from '../src/domain/objective-filters.js';
test('filtres commerciaux : AM et DILE croisés, sans mélange des réseaux',()=>{
 const participants=[{id:'A',kind:'am'},{id:'B',kind:'am'},{id:'D1',kind:'dile',managerId:'A'},{id:'D2',kind:'dile',managerId:'B'}];
 const rows=[{kind:'dile',participantId:'D1',month:'2026-11',zone:'Z'},{kind:'dile',participantId:'D2',month:'2026-11',zone:'Z'},{kind:'am',participantId:'A',month:'2026-11',zone:'Z'}];
 assert.deepEqual(filterObjectiveRows(rows,participants,{kind:'dile',amId:'A'}).map(r=>r.participantId),['D1']);
 assert.equal(filterObjectiveRows(rows,participants,{kind:'dile',amId:'A',dileId:'D2'}).length,0);
 assert.equal(filterObjectiveRows(rows,participants,{kind:'dile',month:'2026-10'}).length,0);
 assert.equal(filterObjectiveRows(rows,participants,{kind:'am',amId:'A'}).length,1);
});
