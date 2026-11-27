import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createProductionServer} from '../server/production.mjs';
import {fixtureAuth} from './auth-fixture.mjs';
const data={requests:[],reservations:[],inbounds:[],catalogue:{products:[],warehouses:[],stock:[],estimates:[],areaManagers:[]}};
const app=createProductionServer({auth:fixtureAuth(),database:{health:async()=>{},close:async()=>{},supplyWorkspace:async()=>data,areaManagerWorkspace:async()=>({...data,chooseManager:true,areaManagers:[]})}});let browser;
try{
 await new Promise(done=>app.server.listen(0,'127.0.0.1',done));browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage();page.setDefaultTimeout(10000);const base=`http://127.0.0.1:${app.server.address().port}`;
 for(const [role,path,label] of [['commercial','demandes','Demandes de stock'],['supply-chain','demandes','Demandes'],['area-manager','stock','Mon stock']]){
  await page.goto(`${base}/${role}?tab=history`);await page.waitForURL(`**/${role}/${path}?tab=history`);await page.getByRole('heading',{name:label,exact:true}).waitFor();
  assert.equal(await page.locator(`.sidebar__nav a[href^="/${role}/${path}"]`).count(),1);
  await page.reload();await page.getByRole('heading',{name:label,exact:true}).waitFor();
 }
 await page.goto(`${base}/commercial/inconnue`);await page.getByRole('heading',{name:'Page introuvable'}).waitFor();
 console.log('Routes explicites : redirections historiques, paramètres conservés, liens, rechargement et page inconnue OK');
}finally{await browser?.close();await app.close();}
