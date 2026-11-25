import pg from 'pg';
import { readFile, mkdir, stat } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { connection, settings } from '../bi/config.mjs';

export function assertLocalTarget(config, identity) {
  const local = new Set(['localhost', '127.0.0.1', '::1']);
  if (!local.has(config.host) || config.database !== 'ukit')
    throw new Error('Opération réservée à la base locale ukit.');
  if (
    identity &&
    (identity.database !== 'ukit' ||
      !['127.0.0.1', '::1'].includes(identity.address))
  )
    throw new Error(
      'Le serveur connecté ne correspond pas à ukit sur la boucle locale.',
    );
}
function run(binary, args, env) {
  return new Promise((resolve, reject) => {
    const p = spawn(binary, args, {
      env,
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
    });
    // Les messages libpq peuvent contenir des informations de connexion : ne pas les afficher.
    p.stderr.resume();
    p.on('error', () =>
      reject(new Error('pg_dump/pg_restore introuvable. Définissez PG_BIN.')),
    );
    p.on('close', (code) =>
      code === 0
        ? resolve()
        : reject(
            new Error(
              `L’outil PostgreSQL a échoué (code ${code}). Aucun reset exécuté.`,
            ),
          ),
    );
  });
}
async function backup(config) {
  const directory = new URL('../../../backups/', import.meta.url);
  await mkdir(directory, { recursive: true });
  const file = fileURLToPath(
    new URL(
      `ukit-before-reset-${new Date().toISOString().replace(/[:.]/g, '-')}.dump`,
      directory,
    ),
  );
  let bin = process.env.PG_BIN;
  if (!bin && process.platform === 'win32') {
    const root = `${process.env.ProgramFiles || 'C:/Program Files'}/PostgreSQL`;
    for (const v of [18, 17, 16, 15, 14]) {
      try {
        await stat(`${root}/${v}/bin/pg_dump.exe`);
        bin = `${root}/${v}/bin`;
        break;
      } catch {}
    }
  }
  const executable = (name) =>
    bin ? `${bin}/${name}${process.platform === 'win32' ? '.exe' : ''}` : name;
  const env = { ...process.env, PGPASSWORD: config.password };
  await run(
    executable('pg_dump'),
    [
      '--host',
      config.host,
      '--port',
      String(config.port),
      '--username',
      config.user,
      '--dbname',
      config.database,
      '--format=custom',
      '--no-password',
      '--file',
      file,
    ],
    env,
  );
  if ((await stat(file)).size === 0)
    throw new Error('Sauvegarde vide : reset annulé.');
  await run(executable('pg_restore'), ['--list', file], env);
  return file;
}
export async function manage(command) {
  if (!['check', 'migrate', 'reset'].includes(command))
    throw new Error('Commande attendue : check, migrate ou reset.');
  const config = connection(settings(), 'target');
  assertLocalTarget(config);
  const client = new pg.Client({
    ...config,
    application_name: 'ukit-local-operations',
  });
  try {
    await client.connect();
    const identity = (
      await client.query(
        'SELECT current_database() AS database,host(inet_server_addr()) AS address',
      )
    ).rows[0];
    assertLocalTarget(config, identity);
    await client.query("SELECT pg_advisory_lock(hashtext('ukit-local-reset'))");
    if (command === 'reset')
      console.log(`Sauvegarde vérifiée : ${await backup(config)}`);
    if (command !== 'check') {
      await client.query('BEGIN');
      try {
        await client.query(
          "SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='60s'",
        );
        if (command === 'reset') {
          const schemas = (
            await client.query(
              "SELECT nspname FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname<>'information_schema'",
            )
          ).rows;
          for (const { nspname } of schemas)
            await client.query(
              `DROP SCHEMA "${nspname.replaceAll('"', '""')}" CASCADE`,
            );
          await client.query(
            'CREATE SCHEMA public AUTHORIZATION CURRENT_USER; REVOKE CREATE ON SCHEMA public FROM PUBLIC',
          );
        }
        await client.query(
          await readFile(new URL('./migrate.sql', import.meta.url), 'utf8'),
        );
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      }
    }
    const tables = (
      await client.query(
        "SELECT table_schema,table_name FROM information_schema.tables WHERE table_schema NOT IN ('information_schema','pg_catalog') ORDER BY 1,2",
      )
    ).rows;
    console.log(
      JSON.stringify({ database: identity.database, local: true, tables }),
    );
  } finally {
    await client.end();
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  manage(process.argv[2] || 'check').catch((e) => {
    console.error(`Opération interrompue : ${e.code || e.message}`);
    process.exitCode = 1;
  });
