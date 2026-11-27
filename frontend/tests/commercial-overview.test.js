import test from 'node:test';
import assert from 'node:assert/strict';
import {commercialNetworks} from '../src/domain/commercial-overview.js';
import {supplyMenus} from '../src/domain/supply-navigation.js';
test('résumé commercial : seuls les AM sont agrégés, stock non doublé et réalisation mensuelle distincte des ventes du jour',()=>{
 const rows=[{kind:'am',participantId:'A',participantName:'Alice',zone:'Z1',effective:100,sold:3,monthSold:60,remaining:40},{kind:'am',participantId:'A',participantName:'Alice',zone:'Z2',effective:50,sold:2,monthSold:20,remaining:30},{kind:'dile',participantId:'D',effective:100,sold:50,remaining:50},{kind:'am',participantId:'B',participantName:'Bob',effective:0,sold:0,remaining:0}];
 const result=commercialNetworks(rows,[{managerId:'A',stock:12,estimatedNeed:25}]);
 assert.equal(result.length,2);assert.equal(result[0].sold,5);assert.equal(result[0].target,150);assert.equal(result[0].stock,12);assert.equal(result[0].need,25);assert.equal(result[0].rate,53);assert.equal(result[1].stock,null);assert.equal(result[1].rate,null);
 assert.equal(commercialNetworks(rows,[],{search:'Alice'}).length,1);assert.equal(commercialNetworks(rows,[],{amId:'B'})[0].id,'B');
});
test('ordre des menus : pilotage commercial avant opérations, stock supply avant approvisionnement, signature en dernier',()=>{
 assert.deepEqual(supplyMenus.commercial.map(m=>m.id),['dashboard','objectifs','performance','analytique','stock','carte','previsions','','livraisons']);
 assert.deepEqual(supplyMenus.supply.map(m=>m.id),['dashboard','stock','carte','previsions','','approvisionnement','signature']);
 assert.equal(supplyMenus.am[0].id,'dashboard');assert.equal(supplyMenus.am.at(-1).id,'signature');
});
