import {profileAnalyticsApi,canReadProfileAnalytics} from '../shared/profile-analytics.js';
import {reportDatabaseFailure} from './database-diagnostics.mjs';
export function registerProfileAnalyticsRoutes(server,database){
 for(const namespace of ['commercial','supply-chain'])for(const kind of namespace==='commercial'?['stock','sales-export','sales']:['stock','sales-export']){
  const path='/api/'+namespace+'/'+kind,api=profileAnalyticsApi(path);
  server.middlewares.use(path,async(req,res)=>{
   res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');
   const params=new URL(req.url,'http://localhost').searchParams;
   if(!canReadProfileAnalytics(req.auth?.user?.role,api,params,req.method)){res.statusCode=req.method==='GET'?403:405;res.end(JSON.stringify({error:'Accès non autorisé pour ce profil ou cette vue.'}));return;}
   params.set('role','dg');if(!params.get('view'))params.set('view','stock');
   if(kind==='sales'){params.set('view','overview');params.set('section','analysis');params.delete('status');}
   try{res.end(JSON.stringify(await(kind==='sales'||kind==='stock'?database.snapshot(params):database.exportSales(params))));}
   catch(error){res.statusCode=error.message==='EXPORT_STALE_SELECTION'?409:error.message==='EXPORT_TOO_LARGE'?422:error.message.startsWith('INVALID_')?400:503;
    if(res.statusCode===503)reportDatabaseFailure('profile_analytics',error);
    res.end(JSON.stringify({error:res.statusCode===409?'Les données ont changé. Actualisez.':res.statusCode===400?'Filtre invalide.':res.statusCode===422?'Export trop volumineux. Réduisez la période.':'Lecture des données indisponible.'}));}
  });
 }
}
