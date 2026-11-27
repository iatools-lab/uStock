import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createProductionServer} from '../server/production.mjs';
import {fixtureAuth} from './auth-fixture.mjs';
const base=[{id:'A',name:'Alice',role:'AREA MANAGER',zone:'Zone 1',am:'A',amName:'Alice'},{id:'B',name:'Bob',role:'AREA MANAGER',zone:'Zone 2',am:'B',amName:'Bob'},{id:'D',name:'DILE Exemple',role:'DILE',zone:'Zone 2',am:'B',amName:'Bob'},{id:'S',name:'Agent Exemple',role:'BA+',zone:'Zone 1',am:'A',amName:'Alice',dile:''}].map(r=>({region:'',department:'',arrondissement:'',mba:'',dile:'',issues:[],...r}));
let rows=structuredClone(base),revision=0;
const app=createProductionServer({auth:fixtureAuth(),database:{health:async()=>{},close:async()=>{},administration:async()=>({rows,revision}),saveSelection:async body=>{assert.equal(body.revision,revision);assert.equal(body.actor,'Utilisateur test');rows=rows.map(r=>r.id===body.id?body.action==='restore-agent'?base.find(a=>a.id===r.id):{...r,...body.profile,edited:true,amName:base.find(a=>a.id===body.profile.am)?.name}:r);return {revision:++revision};}}});let browser;
try{
 await new Promise(done=>app.server.listen(0,'127.0.0.1',done));browser=await chromium.launch({channel:'chrome',headless:true});
 const page=await browser.newPage(),errors=[];page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
 await page.goto(`http://127.0.0.1:${app.server.address().port}/admin/hierarchie`);
 await page.getByRole('button',{name:'Modifier le profil de Agent Exemple',exact:true}).waitFor();
 assert.equal(await page.locator('.sidebar a[href="/admin/hierarchie"] svg').count(),1);assert.equal(await page.locator('.sidebar a[href="/directeur"]').count(),0);
 await page.getByRole('button',{name:/Filtre/}).click();await page.getByLabel('Rôle',{exact:true}).selectOption('DILE');assert.equal(await page.locator('tbody tr').count(),1);
 await page.getByRole('button',{name:'Réinitialiser',exact:true}).click();await page.getByLabel('Zone',{exact:true}).selectOption('Zone 2');assert.equal(await page.locator('tbody tr').count(),2);
 await page.getByRole('button',{name:'Réinitialiser',exact:true}).click();await page.getByRole('button',{name:'Modifier le profil de Agent Exemple',exact:true}).click();
 await page.getByLabel('Nom du profil').fill('Agent Corrigé');await page.getByLabel('Area manager du profil').selectOption('B');await page.getByRole('button',{name:'Enregistrer',exact:true}).click();
 await page.getByRole('button',{name:'Modifier le profil de Agent Corrigé',exact:true}).waitFor();assert.equal(rows.find(r=>r.id==='S').am,'B');
 await page.reload();await page.getByRole('button',{name:'Rétablir la source de Agent Corrigé',exact:true}).click();await page.getByRole('button',{name:'Rétablir la source',exact:true}).click();await page.getByRole('button',{name:'Modifier le profil de Agent Exemple',exact:true}).waitFor();
 for(const width of [320,768,1440]){await page.setViewportSize({width,height:850});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);}
 assert.deepEqual(errors,[]);console.log('Chrome hiérarchie : icônes, filtres, modification, rechargement, restauration et responsive OK');
}finally{await browser?.close();await app.close();}
