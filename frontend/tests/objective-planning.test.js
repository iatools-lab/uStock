import test from 'node:test';
import assert from 'node:assert/strict';
import {buildObjectivePlan,applyObjectiveForecast} from '../shared/objective-planning.js';
const participants=[{id:'A',kind:'am',name:'Alice',zone:'Z'},{id:'D',kind:'dile',managerId:'A',zone:'Z'}];
const target=(month,quantity,kind='am')=>({kind,participantId:kind==='am'?'A':'D',participantName:'Alice',zone:'Z',month,quantity});
const sale=(month,quantity)=>({kind:'am',participantId:'A',zone:'Z',month,quantity});
test('objectifs planifiés : AM prioritaire, report compté une seule fois et ventes à date',()=>{
 const plan=buildObjectivePlan({participants,targets:[target('2026-09',100),target('2026-10',120),target('2026-10',80,'dile')],sales:[sale('2026-09',70),sale('2026-10',90)],start:'2026-10-01',end:'2026-10-31'});
 assert.equal(plan.rows.length,1);assert.equal(plan.rows[0].target,150);assert.equal(plan.rows[0].remaining,60);assert.equal(plan.rows[0].forecastDemand,60);
});
test('objectifs DILE utilisés sans AM ; pas de double cumul des reports sur plusieurs mois',()=>{
 const plan=buildObjectivePlan({participants,targets:[target('2026-09',100,'dile'),target('2026-10',120,'dile')],sales:[sale('2026-09',70),sale('2026-10',90)],start:'2026-09-01',end:'2026-10-31'});
 assert.equal(plan.rows[0].target,220);assert.equal(plan.rows[0].carry,0);assert.equal(plan.rows[0].remaining,60);
});
test('prévisions : objectifs futurs et dernier mois proratisé, filtres détaillés non inventés',()=>{
 const plan=buildObjectivePlan({participants,targets:[target('2026-10',100),target('2026-11',100),target('2026-12',100),target('2027-01',100)],sales:[sale('2026-10',50)],start:'2026-10-01',end:'2026-10-31'});
 assert.equal(plan.until,'2026-12-30');assert.equal(plan.rows[0].forecastDemand,247);
 const capped=buildObjectivePlan({participants,targets:[],sales:[],start:'2026-10-01',end:'2026-10-31',horizon:365});assert.equal(capped.horizon,60);assert.equal(capped.until,'2026-12-30');
 assert.equal(buildObjectivePlan({participants,targets:[],sales:[],start:'2026-10-01',end:'2026-10-31',filters:{product:'X'}}).applicable,false);
});
test('besoins : objectifs relèvent la cible, gardent le mix observé et le total réparti',()=>{
 const forecast={detail:[{id:'A',zone:'Z',label:'Alice',product:'P1',productName:'Kit 1',sold:30,stock:10,target:40,need:30,daily:1},{id:'A',zone:'Z',label:'Alice',product:'P2',productName:'Kit 2',sold:10,stock:5,target:10,need:5,daily:1/3}]};
 const plan={applicable:true,rows:[{amId:'A',zone:'Z',forecastDemand:100}]};
 const result=applyObjectiveForecast(forecast,plan,'zone',90,0);
 assert.equal(result.totals.target,100);assert.equal(result.totals.need,85);assert.equal(result.detail.find(r=>r.product==='P1').target,75);assert.equal(forecast.detail[0].target,40);
 const missing=applyObjectiveForecast({detail:[]},plan,'amId',90,14);assert.equal(missing.unallocatedObjective,100);assert.equal(missing.totals.need,0);
});
