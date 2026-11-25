import pg from "pg";
import { supplyConfiguration } from "./supply-postgres.mjs";
import { userAccounts } from "./queries/user-accounts.mjs";
const args = process.argv.slice(2),
  email = args[args.indexOf("--email") + 1],
  name = args[args.indexOf("--name") + 1];
if (!args.includes("--email") || !args.includes("--name")) {
  console.error(
    'Usage : npm run users:bootstrap -- --email votre@gmail.com --name "Votre nom"',
  );
  process.exitCode = 1;
} else {
  const pool = new pg.Pool(supplyConfiguration());
  try {
    const r = await userAccounts(pool).bootstrap(email, name);
    console.log(
      `Compte administrateur : ${r.email}\nMot de passe temporaire : ${r.temporaryPassword}\nUn changement de mot de passe sera requis à la première connexion.`,
    );
  } catch (e) {
    console.error(e.code || e.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
