import pg from 'pg';
import {readFile} from 'node:fs/promises';
import {supplyConfiguration} from './supply-postgres.mjs';
import {settings} from '../../backend/scripts/bi/config.mjs';
import {userAccounts} from './queries/user-accounts.mjs';
const config=supplyConfiguration();
// Sortie exclusivement transmise au processus de provisionnement local, jamais aux logs.
if(process.argv.includes('--port'))process.stdout.write(String(config.port));
else if(process.argv.includes('--config'))process.stdout.write(JSON.stringify({host:config.host,port:config.port,database:config.database,user:config.user,password:config.password}));
else{
 const client=new pg.Client(config);let transaction=false;
 try{
  await client.connect();
  const {rows:[identity]}=await client.query('SELECT current_database() AS db,host(inet_server_addr()) AS address');
  if(identity.db!=='ukit'||!['127.0.0.1','::1'].includes(identity.address))throw new Error('LOCAL_TARGET_REQUIRED');
  await client.query('BEGIN');transaction=true;
  await client.query("SELECT pg_advisory_xact_lock(hashtext('ukit-local-reset'))");
  await client.query("SET LOCAL lock_timeout='10s'; SET LOCAL statement_timeout='120s'");
  await client.query(await readFile(new URL('../../backend/scripts/operations/migrate.sql',import.meta.url),'utf8'));
  await client.query('COMMIT');transaction=false;
  console.log('Base locale ukit : migrations appliquees, donnees existantes conservees.');
  const accounts=userAccounts({query:(...args)=>client.query(...args),connect:async()=>({query:(...args)=>client.query(...args),release(){}})});
  if(!(await accounts.list()).length){
   const env=settings();
   if(!env.SUPER_ADMIN_EMAIL||!env.SUPER_ADMIN_PASSWORD)throw new Error('SUPER_ADMIN_EMAIL et SUPER_ADMIN_PASSWORD requis pour le premier deploiement.');
   await accounts.bootstrap(env.SUPER_ADMIN_EMAIL,env.SUPER_ADMIN_NAME||'Super administrateur',env.SUPER_ADMIN_PASSWORD);
   console.log('Premier administrateur cree ; mot de passe non affiche.');
  }else console.log('Comptes existants conserves ; aucun mot de passe remplace.');
 }catch(error){if(transaction)await client.query('ROLLBACK').catch(()=>{});console.error(error.code||(['LOCAL_TARGET_REQUIRED'].includes(error.message)||error.message.startsWith('SUPER_ADMIN_')?error.message:'Preparation de ukit impossible : verifier acces local, proprietaire et configuration.'));process.exitCode=1;}
 finally{await client.end().catch(()=>{});}
}
