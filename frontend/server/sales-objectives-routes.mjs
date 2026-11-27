import { SupplyError } from './supply-store.mjs';
export function registerSalesObjectiveRoutes(server,database){
 server.middlewares.use('/api/sales-objectives',async(req,res)=>{
  res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');
  try{
   const user=req.auth?.user;if(!user)throw new SupplyError('Connectez-vous pour continuer.',401);
   if(!['admin','commercial','am'].includes(user.role))throw new SupplyError('Accès non autorisé.',403);
   if(user.role==='am'&&(req.method!=='GET'||!user.managerId))throw new SupplyError('Accès en lecture réservé à votre réseau AM.',403);
   if(req.method==='GET'){
    const params=new URL(req.url,'http://localhost').searchParams;
    if(user.role==='am'&&params.get('view')==='template')throw new SupplyError('Import réservé aux commerciaux.',403);
    const manager=user.role==='am'?user.managerId:user.role==='admin'&&params.get('scope')==='am'?(params.get('managerId')||''):null;
    res.end(JSON.stringify(await database.salesObjectivesWorkspace(params,manager)));return;
   }
   if(req.method!=='POST')throw new SupplyError('Méthode non autorisée.',405);
   if(!req.headers['content-type']?.startsWith('application/json'))throw new SupplyError('Format JSON requis.');
   let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>1000000)throw new SupplyError('Formulaire trop volumineux.',413);}
   let body;try{body=JSON.parse(raw);}catch{throw new SupplyError('Formulaire invalide.');}
   if(!body||typeof body!=='object'||Array.isArray(body))throw new SupplyError('Formulaire invalide.');
   if(!['save','delete','import'].includes(body.action))throw new SupplyError('Action inconnue.');
   body.actor=user.name;
   res.end(JSON.stringify(await database.salesObjectivesAction(body)));
  }catch(e){res.statusCode=e instanceof SupplyError?e.status:503;res.end(JSON.stringify({error:e instanceof SupplyError?e.message:'Objectifs indisponibles. Réessayez.'}));}
 });
}
