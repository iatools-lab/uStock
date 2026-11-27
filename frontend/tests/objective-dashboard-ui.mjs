import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createProductionServer} from '../server/production.mjs';
import {fixtureAuth} from './auth-fixture.mjs';
import {queryStock} from '../server/queries/stock-query.mjs';
import {client} from './director-data.mjs';
import {buildObjectivePlan} from '../shared/objective-planning.js';
const app=createProductionServer({auth:fixtureAuth(),database:{health:async()=>{},close:async()=>{},async snapshot(params){
 const data=await queryStock(client,params);
 if(data.analysis){data.analysis.rows=data.analysis.rows.map(r=>({...r,amId:'A',zone:'Zone 1'}));data.options.ams=[{value:'A',label:'Alice'}];
 data.objectivePlan=buildObjectivePlan({targets:[{kind:'am',participantId:'A',participantName:'Alice',zone:'Zone 1',month:'2026-10',quantity:1000}],participants:[{id:'A',kind:'am',name:'Alice'}],sales:[{kind:'am',participantId:'A',zone:'Zone 1',month:'2026-10',quantity:2}],start:data.analysis.window.start,end:data.analysis.window.end});}
 return data;
}}});let browser;
try{
 await new Promise(done=>app.server.listen(0,'127.0.0.1',done));browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage();page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',e=>errors.push(e.message));const base=`http://127.0.0.1:${app.server.address().port}`;
 await page.goto(base+'/directeur/performance?startDate=2026-10-01&endDate=2026-10-31');
 await page.getByRole('heading',{name:'Réalisation des objectifs commerciaux'}).waitFor();
 const performance=page.locator('.table-panel').filter({has:page.getByRole('heading',{name:'Réalisation des objectifs commerciaux'})});
 assert.match((await performance.innerText()).replace(/[\s\u202f\u00a0]/g,''),/1000/);
 await page.goto(base+'/directeur/previsions?startDate=2026-10-01&endDate=2026-10-31');
 await page.getByRole('heading',{name:'Objectifs commerciaux à couvrir'}).waitFor();
 const values=await page.locator('.commercial-metrics article>strong').allTextContents();
 assert.ok(Number(values[2].replace(/\D/g,''))>=998,'les objectifs augmentent la cible de stock sur 60 jours');
 await page.getByRole('button',{name:'Voir le mix produit : Stock cible',exact:true}).click();await page.getByRole('dialog').waitFor();
 assert.equal(await page.getByRole('dialog').getByRole('heading',{name:'Stock cible',exact:true}).count()>0,true);
 await page.getByRole('button',{name:'Fermer le mix produit'}).click();
 assert.doesNotMatch(await page.locator('.live-analysis[data-live-view="forecast"]').innerText(),/Prévision sur 60 jours maximum/);
 await page.getByRole('button',{name:'Comprendre : Prévisions de besoins',exact:true}).click();
 assert.match(await page.getByRole('note').innerText(),/60 jours maximum/);
 await page.keyboard.press('Escape');
 for(const width of [360,390,768,1024]){
  await page.setViewportSize({width,height:900});
  const overflow=await page.evaluate(()=>({width:innerWidth,document:document.documentElement.scrollWidth,elements:[...document.querySelectorAll('.live-analysis *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1&&!e.closest('.table-scroll,.supply-table-scroll')).slice(0,12).map(e=>({tag:e.tagName,cls:String(e.className),width:e.getBoundingClientRect().width}))}));
  assert.ok(overflow.document<=width+1,JSON.stringify(overflow));
  await page.getByRole('button',{name:'Comprendre : Prévisions de besoins',exact:true}).click();
  const note=await page.getByRole('note').boundingBox();assert.ok(note.x>=0&&note.x+note.width<=width+1,JSON.stringify({width,note}));
  await page.keyboard.press('Escape');
 }
 await page.getByRole('button',{name:'Comprendre : Objectifs commerciaux',exact:true}).click();
 assert.match(await page.getByRole('note').innerText(),/Objectif AM prioritaire/);
 await page.keyboard.press('Escape');
 await page.getByRole('tab',{name:'Par area manager',exact:true}).click();
 await page.getByRole('heading',{name:'Objectifs commerciaux à couvrir'}).waitFor();
 assert.deepEqual(errors,[]);console.log('Chrome : comparaison ventes/objectifs et cible de stock augmentée par les objectifs, onglets zone/AM OK');
}finally{await browser?.close();await app.close();}
