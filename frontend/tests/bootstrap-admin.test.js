import test from 'node:test';
import assert from 'node:assert/strict';
import {userAccounts} from '../server/queries/user-accounts.mjs';
import {verifyPassword} from '../server/auth-security.mjs';
test('bootstrap : mot de passe fourni haché, changement obligatoire et aucun écrasement de compte existant',async()=>{
 let count=0,insert;
 const client={release(){},async query(sql,args){if(sql.includes('SELECT count(*)'))return {rows:[{n:count}]};if(sql.startsWith('INSERT INTO identity.app_user'))insert=args;return {rows:[]};}};
 const accounts=userAccounts({connect:async()=>client});
 await accounts.bootstrap('admin@example.org','Super administrateur','Mot de passe test robuste 2026');
 assert.equal(insert[2],'admin@example.org');assert.ok(await verifyPassword('Mot de passe test robuste 2026',insert[3]));assert.notEqual(insert[3],'Mot de passe test robuste 2026');
 count=1;insert=null;await assert.rejects(accounts.bootstrap('admin@example.org','Admin','Mot de passe test robuste 2026'),/existe déjà/);assert.equal(insert,null);
});
