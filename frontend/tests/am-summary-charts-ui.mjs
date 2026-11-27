import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createProductionServer} from '../server/production.mjs';
import {fixtureAuth} from './auth-fixture.mjs';
const objectiveRows=[{kind:'dile',participantId:'D1',participantName:'DILE Alice',zone:'Zone 1',effective:100,sold:20,monthSold:60,remaining:40,attainment:60},{kind:'dile',participantId:'D2',participantName:'DILE Bob',zone:'Zone 1',effective:50,sold:55,monthSold:55,remaining:0,attainment:110}];
const app=createProductionServer({auth:fixtureAuth(),database:{health:async()=>{},close:async()=>{},areaManagerWorkspace:async()=>({manager:{id:'A',name:'AM test'},areaManagers:[{id:'A',name:'AM test'}],requests:[],shipments:[],holders:[],metrics:{available:{value:10},deployed:{value:75}},catalogue:{products:[],stock:[],estimates:[]}}),salesObjectivesWorkspace:async(params,managerId)=>{assert.equal(managerId,'A');assert.equal(params.get('startDate'),'2026-10-01');return {rows:objectiveRows,participants:[],targets:[],history:[]};}}});let browser;
try{
 await new Promise(done=>app.server.listen(0,'127.0.0.1',done));browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage(),errors=[];page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
 await page.goto(`http://127.0.0.1:${app.server.address().port}/area-manager/dashboard?managerId=A&startDate=2026-10-01&endDate=2026-10-31`);
 for(const title of ['Reste à vendre pour atteindre les objectifs','Réalisation des objectifs par DILE','Contribution des DILE aux ventes'])await page.getByRole('heading',{name:title,exact:true}).waitFor();
 const remaining=page.locator('.chart-frame').filter({has:page.getByRole('heading',{name:'Reste à vendre pour atteindre les objectifs',exact:true})});
 await remaining.getByText('DILE Alice',{exact:true}).first().waitFor();assert.match(await remaining.innerText(),/DILE Alice/);assert.doesNotMatch(await remaining.innerText(),/DILE Bob/);
 const contribution=page.locator('.chart-frame').filter({has:page.getByRole('heading',{name:'Contribution des DILE aux ventes',exact:true})});await contribution.getByText('DILE Bob',{exact:true}).first().waitFor();assert.match(await contribution.innerText(),/DILE Bob/);
 await page.getByRole('button',{name:'Comprendre : Réalisation des objectifs par DILE',exact:true}).click();await page.getByRole('note').waitFor();assert.match(await page.getByRole('note').innerText(),/100/);await page.getByRole('button',{name:'Fermer l’explication',exact:true}).click();
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:900});await page.waitForTimeout(200);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);}
 await page.locator('.navbar-search input').fill('Alice');await page.waitForTimeout(150);assert.doesNotMatch(await contribution.innerText(),/DILE Bob/);
 assert.deepEqual(errors,[]);console.log('Résumé AM : reste, réalisation, contribution DILE, dates, recherche, explications et responsive OK');
}finally{await browser?.close();await app.close();}
