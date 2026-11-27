import test from 'node:test';
import assert from 'node:assert/strict';
import {objectiveLedger,matchObjectiveParticipant,nextMonth,objectiveMonth} from '../shared/sales-objectives.js';
import {objectivesWorkbook} from '../server/objectives-workbook.mjs';
import {aggregateObjectiveSales,scopeObjectiveCatalogue} from '../server/queries/sales-objectives.mjs';
const target=(month,quantity,extra={})=>({kind:'am',participantId:'A',participantName:'Alice',zone:'Z',month,quantity,...extra});
const sale=(month,quantity,extra={})=>target(month,quantity,extra);
test('toutes périodes : les ventes antérieures à 2020 restent lisibles sans élargir la saisie des objectifs',()=>{
 const row=objectiveLedger([target('2016-06',0,{trackingOnly:true})],[sale('2016-06',7)],'2016-06','2026-11')[0];
 assert.equal(row.sold,7);assert.equal(row.remaining,0);assert.equal(objectiveMonth('2016-06'),false);
});
test('plusieurs lignes du même mois sont additionnées sans dupliquer les ventes',()=>{
 const rows=objectiveLedger([target('2026-10',100,{arrondissement:'A'}),target('2026-10',50,{arrondissement:'B'})],[sale('2026-10',80)],'2026-10','2026-11');
 assert.equal(rows.length,1);assert.equal(rows[0].base,150);assert.equal(rows[0].sold,80);assert.equal(rows[0].remaining,70);assert.equal(rows[0].components.length,2);
});
test('le réseau AM contient ses DILE uniquement et leurs ventes incluent leur équipe',()=>{
 const participants=[{id:'D1',kind:'dile',managerId:'A',zone:'Z'},{id:'D2',kind:'dile',managerId:'B',zone:'Autre'}];
 assert.deepEqual(scopeObjectiveCatalogue({participants},'A').participants.filter(p=>p.kind==='dile').map(p=>p.id),['D1']);
 const byId=new Map([['seller',{dileId:'D1'}],['D1',{amId:'A',zone:'Z',role:'DILE'}]]);
 const rows=aggregateObjectiveSales([{holder_id:'seller',month:'2026-11',quantity:3},{holder_id:'D1',month:'2026-11',quantity:2}],{byId,decorate:r=>({...r,amId:'B',zone:'Autre'})});
 assert.equal(rows.find(r=>r.kind==='am').participantId,'A');
 assert.equal(rows.find(r=>r.kind==='dile').quantity,5);
});
test('objectifs : le reste se cumule, les ventes ne sont déduites qu’une fois',()=>{
 const targets=[target('2026-10',100),target('2026-11',120),target('2026-12',90)],sales=[sale('2026-10',80),sale('2026-11',100)];
 const nov=objectiveLedger(targets,sales,'2026-11','2026-12')[0];
 assert.equal(nov.carry,20);assert.equal(nov.effective,140);assert.equal(nov.remaining,40);
 assert.equal(objectiveLedger(targets,sales,'2026-12','2026-12')[0].effective,130);
});
test('objectifs : surperformance sans crédit et mois sans base explicite',()=>{
 assert.equal(objectiveLedger([target('2026-10',100),target('2026-11',120)],[sale('2026-10',150)],'2026-11','2026-11')[0].effective,120);
 const row=objectiveLedger([target('2026-10',100)],[sale('2026-10',20),sale('2026-11',30)],'2026-12','2026-12')[0];
 assert.equal(row.carry,50);assert.equal(row.base,0);assert.equal(row.configured,false);
});
test('objectifs : pas de projection du mois non terminé, année suivante et séparation des profils',()=>{
 assert.equal(nextMonth('2026-12'),'2027-01');assert.equal(objectiveMonth('2026-13'),false);
 assert.equal(objectiveLedger([target('2026-10',100)],[],'2026-11','2026-10')[0].carry,null);
 const rows=objectiveLedger([target('2026-10',100),target('2026-10',50,{kind:'dile'})],[sale('2026-10',80)],'2026-11','2026-11');
 assert.deepEqual(rows.map(r=>r.carry),[20,50]);
});
test('fichier objectifs : 8 AM, 47 DILE, versions distinctes et décimales conservées',async()=>{
 const book=await objectivesWorkbook([]),global=book.sheets.find(s=>s.name==='OBJ GLOBAL');
 assert.equal(global.rows.length,55);assert.equal(global.rows.filter(r=>r.kind==='am').length,8);
 assert.equal(global.rows.filter(r=>r.kind==='dile').length,47);
 assert.deepEqual(global.rows[0].cells.map(c=>c.month),['2026-08','2026-09','2026-10','2026-11','2026-12']);
 assert.equal(global.rows[0].cells[0].rawQuantity,252.84);assert.equal(global.rows[0].cells[0].quantity,253);
 assert.equal(book.sheets.length,2);
});
test('aucun participant ambigu choisi ; ventes remontées uniquement aux parents déclarés',()=>{
 assert.equal(matchObjectiveParticipant('Armand','am',[{kind:'am',id:'1',name:'Armand Un'},{kind:'am',id:'2',name:'Armand Deux'}]),null);
 const context={byId:new Map([['seller',{dileId:'D'}]]),decorate:r=>({...r,amId:'A',zone:'Z'})};
 const rows=aggregateObjectiveSales([{holder_id:'seller',month:'2026-10',quantity:4}],context);
 assert.deepEqual(rows.map(r=>[r.kind,r.participantId,r.quantity]),[['am','A',4],['dile','D',4]]);
});
