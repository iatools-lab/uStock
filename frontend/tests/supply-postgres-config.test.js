import test from "node:test";
import assert from "node:assert/strict";
import {
  supplyConfiguration,
  openPostgresSupplyStore,
} from "../server/supply-postgres.mjs";

test("les écritures d’approvisionnement utilisent uniquement la destination locale ukit", () => {
  const env = {
    TARGET_DATABASE_URL: "",
    DATABASE_URL: "",
    TARGET_DB_HOST: "localhost",
    TARGET_DB_PORT: "5432",
    TARGET_DB_DATABASE: "ukit",
    TARGET_DB_USER: "test-local",
    TARGET_DB_PASSWORD: "test-only",
    TARGET_DB_SSLMODE: "disable",
    SOURCE_DB_HOST: "upya.example",
    SOURCE_DB_DATABASE: "UPYADataDB",
    SOURCE_DB_USER: "reader",
    SOURCE_DB_PASSWORD: "source-only",
  };
  const config = supplyConfiguration(env);
  assert.equal(config.host, "localhost");
  assert.equal(config.database, "ukit");
  assert.equal(config.user, "test-local");
  assert.equal(config.password, "test-only");
  assert.throws(
    () => supplyConfiguration({ ...env, TARGET_DB_HOST: "upya.example" }),
    /local ukit/,
  );
  assert.throws(
    () => supplyConfiguration({ ...env, TARGET_DB_DATABASE: "UPYADataDB" }),
    /local ukit/,
  );
  assert.throws(
    () =>
      openPostgresSupplyStore({
        config: { host: "upya.example", database: "ukit" },
      }),
    /locale ukit/,
  );
  assert.throws(
    () =>
      openPostgresSupplyStore({
        config: { host: "localhost", database: "UPYADataDB" },
      }),
    /locale ukit/,
  );
});
