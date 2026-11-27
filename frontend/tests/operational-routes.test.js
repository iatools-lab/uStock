import test from 'node:test';
import assert from 'node:assert/strict';
import {supplyMenus,supplyMenuPath,supplyMenuId} from '../src/domain/supply-navigation.js';
test('chaque menu possède une URL explicite unique qui retrouve son module métier',()=>{
 for(const role of ['am','commercial','supply']){
  const paths=supplyMenus[role].map(m=>supplyMenuPath(role,m.id));
  assert.equal(paths.length,new Set(paths).size);
  for(const m of supplyMenus[role]){assert.ok(supplyMenuPath(role,m.id));assert.equal(supplyMenuId(role,supplyMenuPath(role,m.id)),m.id);}
 }
 assert.equal(supplyMenuPath('commercial',''),'demandes');assert.equal(supplyMenuPath('supply',''),'demandes');assert.equal(supplyMenuPath('am',''),'stock');
});
