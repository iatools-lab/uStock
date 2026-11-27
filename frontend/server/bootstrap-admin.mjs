import pg from "pg";
import { supplyConfiguration } from "./supply-postgres.mjs";
import { userAccounts } from "./queries/user-accounts.mjs";
import {settings} from '../../backend/scripts/bi/config.mjs';
const env=settings();
const args = process.argv.slice(2),
  email = args.includes('--email')?args[args.indexOf("--email") + 1]:env.SUPER_ADMIN_EMAIL,
  name = args.includes('--name')?args[args.indexOf("--name") + 1]:env.SUPER_ADMIN_NAME||'Super administrateur';
if (!email || (!args.includes('--email')&&!env.SUPER_ADMIN_PASSWORD)) {
  console.error(
    'Usage : npm run users:bootstrap -- --email votre@gmail.com --name "Votre nom"',
  );
  process.exitCode = 1;
} else {
  const pool = new pg.Pool(supplyConfiguration());
  try {
    const r = await userAccounts(pool).bootstrap(email, name,env.SUPER_ADMIN_PASSWORD);
    if(env.SUPER_ADMIN_PASSWORD)console.log(`Compte administrateur créé : ${r.email}. Changement du mot de passe requis à la première connexion.`);
    else console.log(
      `Compte administrateur : ${r.email}\nMot de passe temporaire : ${r.temporaryPassword}\nUn changement de mot de passe sera requis à la première connexion.`,
    );
  } catch (e) {
    console.error(e.code || e.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
