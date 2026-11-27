import test from 'node:test';
import assert from 'node:assert/strict';
import {recentFirst} from '../src/domain/recent-first.js';
test('listes : dates décroissantes, mois décroissants, dates absentes en dernier sans mutation',()=>{
 const rows=[{id:'old',createdAt:'2026-01-01'},{id:'missing'},{id:'new',createdAt:'2026-11-01'}];
 assert.deepEqual(recentFirst(rows).map(r=>r.id),['new','old','missing']);assert.equal(rows[0].id,'old');
 assert.deepEqual(recentFirst([{month:'2026-08'},{month:'2026-11'}]).map(r=>r.month),['2026-11','2026-08']);
});
