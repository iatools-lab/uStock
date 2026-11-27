import pg from "pg";
import { connection, settings } from "../../backend/scripts/bi/config.mjs";
import { SupplyError } from "./supply-store.mjs";
import { supplyRepository } from "./queries/supply-persistence.mjs";

export function supplyConfiguration(overrides = {}) {
  const config = connection(settings(overrides), "target");
  if (
    !["localhost", "127.0.0.1", "::1"].includes(config.host) ||
    config.database !== "ukit"
  )
    throw new SupplyError(
      "Les demandes doivent être enregistrées dans PostgreSQL local ukit.",
      503,
    );
  return {
    ...config,
    application_name: "ustock-supply",
    max: 5,
    idleTimeoutMillis: 30000,
  };
}

export function openPostgresSupplyStore({
  config = supplyConfiguration(),
} = {}) {
  if (
    !["localhost", "127.0.0.1", "::1"].includes(config.host) ||
    config.database !== "ukit"
  )
    throw new SupplyError("Destination PostgreSQL locale ukit requise.", 503);
  const pool = new pg.Pool(config);
  let closing;
  pool.on("error", () => {});
  async function execute(method, args, write = false) {
    const client = await pool.connect();
    try {
      await client.query(
        write ? "BEGIN" : "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
      );
      await client.query(
        "SET LOCAL lock_timeout='10s'; SET LOCAL statement_timeout='30s'",
      );
      const identity = (
        await client.query(
          "SELECT current_database() AS database,host(inet_server_addr()) AS address",
        )
      ).rows[0];
      if (
        identity.database !== "ukit" ||
        !["127.0.0.1", "::1"].includes(identity.address)
      )
        throw new SupplyError(
          "Le serveur connecté n’est pas PostgreSQL local ukit.",
          503,
        );
      const ready = (
        await client.query(
          "SELECT version FROM supply.schema_version WHERE version=9",
        )
      ).rows.length;
      if (!ready)
        throw new SupplyError(
          "Préparez ukit avec npm run operations:migrate dans backend.",
          503,
        );
      // Sérialise les décisions concurrentes, y compris entre plusieurs processus.
      if (write)
        await client.query(
          "SELECT pg_advisory_xact_lock(hashtext('ustock-supply-write'))",
        );
      const result = await supplyRepository(client)[method](...args);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      if (error instanceof SupplyError) throw error;
      if (["23505", "55P03", "40001", "40P01"].includes(error.code))
        throw new SupplyError(
          "Une autre opération a modifié la demande ou réservé ces kits. Actualisez.",
          409,
        );
      if (["23514", "23503", "22P02", "22007", "22008"].includes(error.code))
        throw new SupplyError(
          "Données de demande invalides. Vérifiez les quantités, dates et identifiants.",
          400,
        );
      throw new SupplyError(
        "PostgreSQL local ukit est indisponible. Vérifiez la connexion et la migration.",
        503,
      );
    } finally {
      client.release();
    }
  }
  const reads = [
    "list",
    "get",
    "reservations",
    "allocatedSerials",
    "inbounds",
    "directList",
    "directReservations",
    "objectiveList", "objectiveHistory",
  ];
  const writes = [
    "create",
    "update",
    "transmit",
    "review",
    "cancel",
    "prepare",
    "dispatch",
    "receive",
    "resolve",
    "reconcileSource",
    "inbound",
    "directSend",
    "directReceive",
    "directReconcile",
    "objectiveSave", "objectiveDelete",
  ];
  return {
    ...Object.fromEntries(
      reads.map((name) => [name, (...args) => execute(name, args)]),
    ),
    ...Object.fromEntries(
      writes.map((name) => [name, (...args) => execute(name, args, true)]),
    ),
    close: () => (closing ||= pool.end()),
  };
}
