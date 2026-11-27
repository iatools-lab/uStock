import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createProductionServer} from '../server/production.mjs';
import {fixtureSession} from './auth-fixture.mjs';
import {queryStock} from '../server/queries/stock-query.mjs';
import {client} from './director-data.mjs';
import {profileAnalyticsMenus} from '../shared/profile-analytics.js';
let role='commercial';
const auth={close:async()=>{},handle:async(req,res)=>{req.auth={...fixtureSession,user:{...fixtureSession.user,role}};if(new URL(req.url,'http://localhost').pathname==='/api/auth/session'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify(req.auth));return true;}return false;}};
const app=createProductionServer({auth,database:{health:async()=>{},close:async()=>{},snapshot:p=>queryStock(client,p),exportSales:async p=>({total:Number(p.get('expectedCount')),rows:[]})}});let browser;
try{
 await new Promise(done=>app.server.listen(0,'127.0.0.1',done));browser=await chromium.launch({channel:'chrome',headless:true});
 const page=await browser.newPage(),errors=[];page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
 for(role of ['commercial','supply']){
  const namespace=role==='commercial'?'commercial':'supply-chain';
  for(const [menu,,view] of profileAnalyticsMenus[role]){
   const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/'+namespace+'/stock');
   await page.goto('http://127.0.0.1:'+app.server.address().port+'/'+namespace+'/'+menu);
   assert.equal((await response).status(),200);await page.locator('.live-stock .panel:visible').first().waitFor();
   assert.equal(await page.locator('.sidebar a[aria-current="page"]').count(),1);
   assert.doesNotMatch(await page.locator('main').innerText(),/Données réelles indisponibles|Page introuvable/);
   const button=page.locator('.sales-download button').first();
   if(await button.count()){
    const request=page.waitForRequest(r=>new URL(r.url()).pathname==='/api/'+namespace+'/sales-export');await button.click();await request;
   }
   for(const width of [390,1440]){await page.setViewportSize({width,height:900});await page.waitForTimeout(150);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,namespace+'/'+menu+' '+width);}
   console.log(namespace+'/'+menu+' : composant partagé, API dédiée, vue '+view+' et responsive OK');
  }
 }
 assert.deepEqual(errors,[]);
}finally{await browser?.close();await app.close();}
