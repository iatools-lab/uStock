import {fixtureAuth} from "./auth-fixture.mjs";
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createProductionServer } from '../server/production.mjs';
import { queryStock } from '../server/queries/stock-query.mjs';
import { client } from './director-data.mjs';
const app=createProductionServer({auth:fixtureAuth(),database:{snapshot:params=>queryStock(client,params),health:async()=>{},close:async()=>{}}});let browser;
try{
 await new Promise(done=>app.server.listen(0,'127.0.0.1',done));
 const base=`http://127.0.0.1:${app.server.address().port}`;
 browser=await chromium.launch({channel:'chrome',headless:true});
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 // Les deux interfaces partagent le stock national et le même panneau de filtres.
 const summaries=[];
 for(const path of ['/directeur/stock-national','/supply-chain/stock','/commercial/stock']){
  await page.goto(base+path+'?startDate=2026-10-01&endDate=2026-10-31');
  await page.locator('.national-summary').waitFor();
  summaries.push(await page.locator('.national-summary').innerText());
  for(const card of await page.locator('.national-summary .kpi-mix-card').all()){
   await card.click();await page.getByRole('dialog').waitFor();
   assert.equal(await page.getByRole('dialog').locator('.product-state-table tbody tr').count()>0,true);
   await page.getByRole('button',{name:'Fermer le mix produit'}).click();
  }
  await page.locator('.national-summary .kpi-mix-card').first().focus();await page.keyboard.press('Enter');await page.getByRole('dialog').waitFor();await page.keyboard.press('Escape');
  let calls=0;const countRequest=request=>{if(request.url().includes('/api/local-stock'))calls++;};page.on('request',countRequest);
  const originalUrl=page.url(),originalKpis=await page.locator('.national-summary').innerText();
  await page.locator('.navbar-search input').fill('introuvable-rapidite-987');
  await page.waitForFunction(()=>document.querySelectorAll('.territory-card').length===0);
  await page.waitForTimeout(450);
  assert.equal(calls,0,'la recherche ne doit déclencher aucune requête métier');
  assert.equal(page.url(),originalUrl);assert.equal(await page.locator('.national-summary').innerText(),originalKpis);
  await page.locator('.navbar-search input').fill('');
  await page.locator('.territory-card').first().waitFor();page.off('request',countRequest);
  if(path.startsWith('/supply-chain')){
   assert.equal(await page.getByRole('heading',{name:'Stock disponible',exact:true}).count(),1);
   assert.deepEqual(await page.locator('.sidebar__nav a[href^="/supply-chain"]').allTextContents(),['Résumé','Demandes','Approvisionnements','Stock disponible','Ma signature']);
  }
  if(path.startsWith('/commercial')){
   assert.equal(await page.getByRole('heading',{name:'Stock national',exact:true}).count(),1);
   assert.deepEqual(await page.locator('.sidebar__nav a[href^="/commercial"]').allTextContents(),['Résumé','Objectifs de vente','Demandes de stock','Stock national','Livraisons et réceptions']);
  }
  await page.locator('.filter-trigger').click();
  for(const label of ['Période','Début de période','Fin de période','Produit','Zone','Area manager','État'])await page.getByLabel(label,{exact:true}).waitFor();
  assert.equal(await page.getByLabel('Début de période',{exact:true}).inputValue(),'2026-10-01');
  await page.getByRole('button',{name:'Fermer les filtres',exact:true}).click();
  for(const label of ['Zone','Area manager','Détenteur']){
   await page.getByRole('button',{name:label,exact:true}).click();
   await page.locator('.territory-card--unassigned .territory-mix-button').click();
   await page.getByRole('dialog').waitFor();
   assert.equal(await page.getByRole('dialog').locator('tbody tr').count(),2);
   await page.getByRole('button',{name:'Fermer le mix produit'}).click();
  }
 }
 assert.equal(summaries[0],summaries[1]);
 assert.equal(summaries[0],summaries[2]);
 await page.goto(base+'/directeur/stock-national');
 for(const label of ['Zone','Area manager','Détenteur']){
  await page.getByRole('button',{name:label,exact:true}).click();
  await page.locator('.territory-card--unassigned .territory-mix-button').click();
  const dialog=page.getByRole('dialog');await dialog.waitFor();
  assert.equal(await dialog.locator('tbody tr').count(),2);
  assert.ok((await dialog.innerText()).includes('Kit Alpha'));
  await page.getByRole('button',{name:'Fermer le mix produit'}).click();
 }
 await page.goto(base+'/directeur/carte');
 await page.getByRole('button',{name:'Région non renseignée',exact:true}).click();
 await page.getByRole('dialog').waitFor();assert.equal(await page.locator('dialog tbody tr').count(),2);
 await page.getByRole('button',{name:'Fermer le mix produit'}).click();
 for(const path of ['/dc','/am','/it']){await page.goto(base+path);await page.waitForURL(base+'/admin/users');}
 await page.goto(base+'/directeur');
 await page.getByRole('heading',{name:'Kits défectueux par produit',exact:true}).waitFor();
 await page.getByRole('heading',{name:'Stock par produit',exact:true}).waitFor();
 assert.equal(await page.locator('.custody-panel').count(),0);
 assert.equal(await page.getByRole('heading',{name:'Répartition par zone',exact:true}).count(),0);
 assert.equal(Number((await page.locator('.overview-metric').last().locator('strong').innerText()).replace(/\D/g,'')),1);
 async function chartBeforeTables(){
  await page.locator('.live-stock > p[role="status"]').waitFor({state:'hidden'});
  await page.locator('.apexcharts-canvas').first().waitFor();
  assert.ok(await page.evaluate(()=>{const nodes=[...document.querySelectorAll('.live-stock .apex-chart,.live-stock .table-panel')];const firstTable=nodes.findIndex(n=>n.classList.contains('table-panel'));return firstTable<0||nodes.slice(firstTable).every(n=>!n.classList.contains('apex-chart'));}));
 }
 await page.goto(base+'/directeur/previsions?startDate=2026-10-01&endDate=2026-10-31');await chartBeforeTables();
 for(const label of ['Par area manager','Par kit']){await page.getByRole('tab',{name:label,exact:true}).click();await chartBeforeTables();}
 await page.goto(base+'/directeur/analytique?startDate=2026-10-01&endDate=2026-10-31');await chartBeforeTables();
 for(const label of ['Kit','État']){await page.getByRole('tab',{name:label,exact:true}).click();await chartBeforeTables();}
 await page.setViewportSize({width:390,height:844});await page.goto(base+'/directeur/stock-national');
 await page.locator('.territory-card--unassigned .territory-mix-button').click();await page.getByRole('dialog').waitFor();
 assert.deepEqual(errors,[]);
 console.log('DG seul, mix sans rattachement (3 niveaux + region), graphiques avant tableaux et mobile : OK.');
}finally{await browser?.close();await app.close();}
