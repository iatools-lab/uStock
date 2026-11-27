import pg from 'pg';
import { access } from 'node:fs/promises';
import { configuration } from './local-database.mjs';
import { databaseFailure } from './database-diagnostics.mjs';
import {supplyConfiguration} from './supply-postgres.mjs';
const local=process.argv.includes('--target');
let client;
try{
  const config=local?supplyConfiguration():configuration();
  console.log('Configuration PostgreSQL chargée ; test de connexion en lecture seule.');
  client=new pg.Client(config);client.on('error',()=>{});await client.connect();
  const result=await client.query(`SELECT current_database() AS database,current_setting('transaction_read_only') AS readonly`);
  console.log(JSON.stringify(result.rows[0]));
  if(local){
    await client.query('SELECT version FROM supply.schema_version WHERE version=9');
    await client.query('SELECT 1 FROM identity.app_user LIMIT 1');
    await client.query('SELECT 1 FROM supply.sales_objective LIMIT 1');
    console.log('PostgreSQL local ukit : connexion et tables des comptes et demandes accessibles.');
  }else{
  for(const table of ['dim_asset','dim_agents','fct_asset_holding_periods','fct_asset_lifecycle','fct_asset_stock_daily'])await client.query(`SELECT 1 FROM bi_schema.${table} LIMIT 1`);
  await client.query('SELECT 1 FROM raw_upowa_schema.crm_contracts LIMIT 1');
  await access(new URL('./Agents_Terrain_Uniformises.xlsx',import.meta.url));
  console.log('Connexion, droits de lecture BI et présence du référentiel : OK.');
  }
}catch(error){console.error(JSON.stringify(databaseFailure(error)));process.exitCode=1;}
finally{await client?.end().catch(()=>{});}
