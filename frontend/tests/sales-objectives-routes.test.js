import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {registerSalesObjectiveRoutes} from '../server/sales-objectives-routes.mjs';
test('objectifs : accès commercial/admin uniquement et auteur imposé par la session',async()=>{
 let handler,saved,scopedManager;
 registerSalesObjectiveRoutes({middlewares:{use:(_path,h)=>handler=h}},{salesObjectivesWorkspace:async(_params,manager)=>{scopedManager=manager;return {rows:[]};},salesObjectivesAction:async body=>{saved=body;return {saved:1};}});
 const server=createServer((req,res)=>{const role=req.headers['x-test-role'];if(role)req.auth={user:{role,name:'Auteur connecté',managerId:req.headers['x-test-manager']}};handler(req,res);});
 await new Promise(done=>server.listen(0,'127.0.0.1',done));const url=`http://127.0.0.1:${server.address().port}/`;
 try{
  assert.equal((await fetch(url)).status,401);
  for(const role of ['am','supply','dg'])assert.equal((await fetch(url,{headers:{'x-test-role':role}})).status,403);
  for(const role of ['admin','commercial'])assert.equal((await fetch(url,{headers:{'x-test-role':role}})).status,200);
  const amHeaders={'x-test-role':'am','x-test-manager':'AM-1'};
  assert.equal((await fetch(url+'?managerId=AM-2',{headers:amHeaders})).status,200);assert.equal(scopedManager,'AM-1');
  assert.equal((await fetch(url+'?scope=am&managerId=AM-2',{headers:amHeaders})).status,200);assert.equal(scopedManager,'AM-1');
  assert.equal((await fetch(url+'?scope=am&managerId=AM-2',{headers:{'x-test-role':'admin'}})).status,200);assert.equal(scopedManager,'AM-2');
  assert.equal((await fetch(url+'?scope=am',{headers:{'x-test-role':'admin'}})).status,200);assert.equal(scopedManager,'');
  assert.equal((await fetch(url+'?view=template',{headers:amHeaders})).status,403);
  assert.equal((await fetch(url,{method:'POST',headers:amHeaders})).status,403);
  const result=await fetch(url,{method:'POST',headers:{'content-type':'application/json','x-test-role':'commercial'},body:JSON.stringify({action:'save',actor:'Usurpé',entries:[]})});
  assert.equal(result.status,200);assert.equal(saved.actor,'Auteur connecté');
 }finally{await new Promise(done=>server.close(done));}
});
