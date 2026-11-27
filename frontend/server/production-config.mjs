export function validateProductionConfig(env){
 if(env.NODE_ENV!=='production')return;
 let origin;try{origin=new URL(env.PUBLIC_ORIGIN);}catch{throw new Error('PUBLIC_ORIGIN HTTPS requis en production.');}
 if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)throw new Error('PUBLIC_ORIGIN doit être une origine HTTPS sans chemin.');
 if(String(env.UKIT_AUTH_DISABLED)==='true')throw new Error('UKIT_AUTH_DISABLED doit être false en production.');
}
