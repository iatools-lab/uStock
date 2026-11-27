import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createProductionServer} from '../server/production.mjs';
import {fixtureAuth} from './auth-fixture.mjs';
import {queryStock} from '../server/queries/stock-query.mjs';
import {client} from './director-data.mjs';
const app=createProductionServer({auth:fixtureAuth(),database:{health:async()=>{},close:async()=>{},snapshot:p=>queryStock(client,p),supplyWorkspace:async()=>({requests:[],shipments:[],reservations:[],catalogue:{products:[],stock:[],estimates:[],selectionRevision:1}}),salesObjectivesWorkspace:async()=>({rows:[],participants:[]})}});let browser;
try{
 await new Promise(done=>app.server.listen(0,'127.0.0.1',done));browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage(),errors=[];page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
 const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/commercial/sales');
 await page.goto(`http://127.0.0.1:${app.server.address().port}/commercial/dashboard?startDate=2026-10-01&endDate=2026-10-31`);
 const result=await(await response).json();assert.equal(result.analysis.window.granularity,'day');assert.equal(result.analysis.window.start,'2026-10-01');assert.equal(result.analysis.window.end,'2026-10-31');
 for(const title of ['Évolution des ventes','Ventes par type de kit','Évolution des ventes par kit'])await page.getByRole('heading',{name:title,exact:true}).waitFor();
 assert.equal(result.analysis.rows.filter(r=>r.status==='DEPLOYED').reduce((n,r)=>n+r.quantity,0),2);
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:900});await page.waitForTimeout(250);const layout=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,wide:[...document.querySelectorAll('main *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,8).map(e=>e.className)}));assert.equal(layout.overflow,false,width+' '+JSON.stringify(layout.wide));}
 const filtered=page.waitForRequest(r=>new URL(r.url()).pathname==='/api/commercial/sales'&&new URL(r.url()).searchParams.get('product')==='P1');
 await page.goto(`http://127.0.0.1:${app.server.address().port}/commercial/dashboard?startDate=2026-10-01&endDate=2026-10-31&product=P1&amId=A`);const url=new URL((await filtered).url());assert.equal(url.searchParams.get('amId'),'A');
 assert.deepEqual(errors,[]);console.log('Résumé commercial : trois graphiques de vente, jours du mois, API dédiée, filtres produit/AM et responsive OK');
}finally{await browser?.close();await app.close();}
