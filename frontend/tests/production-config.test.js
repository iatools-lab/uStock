import test from 'node:test';
import assert from 'node:assert/strict';
import {validateProductionConfig} from '../server/production-config.mjs';
test('production : HTTPS obligatoire et contournement présentation refusé',()=>{
 const env={NODE_ENV:'production',PUBLIC_ORIGIN:'https://ustock.upowa.org',UKIT_AUTH_DISABLED:'false'};
 assert.doesNotThrow(()=>validateProductionConfig(env));
 for(const PUBLIC_ORIGIN of ['', 'http://ustock.upowa.org','https://ustock.upowa.org/path','https://user:pass@ustock.upowa.org'])assert.throws(()=>validateProductionConfig({...env,PUBLIC_ORIGIN}));
 assert.throws(()=>validateProductionConfig({...env,UKIT_AUTH_DISABLED:'true'}));
});
