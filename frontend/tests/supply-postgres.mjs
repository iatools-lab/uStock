import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import {
  openPostgresSupplyStore,
  supplyConfiguration,
} from "../server/supply-postgres.mjs";

const prefix = `test-pg-${randomUUID()}`;
const catalogue = {
  areaManagers: [{ id: prefix, name: "Test AM" }],
  products: [{ id: prefix, name: "Test kit" }],
  warehouses: [{ id: prefix, name: "Test entrepôt" }],
  stock: [{ warehouseId: prefix, productId: prefix, quantity: 3 }],
};
const config = supplyConfiguration();
const a = openPostgresSupplyStore(),
  b = openPostgresSupplyStore();
const verify = new pg.Client(config);
let sequence = 0;
const create = () =>
  a.create(
    {
      requestKey: `${prefix}-${sequence++}`,
      managerId: prefix,
      actor: "AM test",
      neededOn: "2026-12-01",
      lines: [{ productId: prefix, quantity: 3 }],
    },
    catalogue,
  );
const transmit = (store, r) =>
  store.transmit({
    action: "transmit",
    id: r.id,
    version: r.version,
    actor: "Commercial test",
    lines: [{ productId: prefix, quantity: 3 }],
  });
try {
  await verify.connect();
  const before = Number(
    (await verify.query("SELECT count(*) n FROM supply.supply_request")).rows[0]
      .n,
  );
  let r = await create();
  assert.equal(r.status, "PROPOSED");
  assert.equal(r.neededOn, "2026-12-01");
  assert.equal((await b.get(r.id)).id, r.id);
  const idem = await b.create(
    { requestKey: `${prefix}-0`, managerId: prefix },
    catalogue,
  );
  assert.equal(idem.id, r.id);
  await assert.rejects(
    () =>
      a.update(
        {
          id: r.id,
          version: r.version,
          managerId: prefix,
          actor: "AM test",
          neededOn: "2026-12-01",
          lines: [{ productId: "accessoire", quantity: 1 }],
        },
        catalogue,
      ),
    /inconnu/,
  );
  assert.equal((await b.get(r.id)).version, 1);
  r = await a.update(
    {
      id: r.id,
      version: r.version,
      managerId: prefix,
      actor: "AM test",
      neededOn: "2026-12-03",
      lines: [{ productId: prefix, quantity: 4 }],
    },
    catalogue,
  );
  assert.equal(r.lines[0].managerProposed, 4);
  assert.equal(r.version, 2);
  r = await transmit(a, r);
  assert.equal(r.lines[0].requested, 3);
  assert.equal(r.lines[0].managerProposed, 4);
  const other = await transmit(b, await create());
  const updatedRequestId = r.id;
  const approve = (store, x) =>
    store.review(
      {
        action: "approve",
        id: x.id,
        version: x.version,
        actor: "Supply test",
        warehouseId: prefix,
        lines: [{ productId: prefix, quantity: 3 }],
      },
      catalogue,
    );
  const results = await Promise.allSettled([approve(a, r), approve(b, other)]);
  assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(results.find((x) => x.status === "rejected").reason.status, 409);
  r = results.find((x) => x.status === "fulfilled").value;
  assert.equal(
    (await a.reservations()).find((x) => x.warehouseId === prefix).quantity,
    3,
  );
  await assert.rejects(() => approve(b, r), /état/);
  const kits = [1, 2, 3].map((n) => ({
    serialNumber: `${prefix}-KIT-${n}`,
    productId: prefix,
    warehouseId: prefix,
  }));
  await assert.rejects(
    () =>
      a.prepare(
        {
          id: r.id,
          version: r.version,
          actor: "Supply test",
          serialNumbers: [kits[0].serialNumber, kits[0].serialNumber],
        },
        kits,
      ),
    /deux fois/,
  );
  r = await a.prepare(
    {
      id: r.id,
      version: r.version,
      actor: "Supply test",
      serialNumbers: kits.map((k) => k.serialNumber),
    },
    kits,
  );
  assert.equal(r.lines[0].prepared, 3);
  await assert.rejects(
    () =>
      a.dispatch(
        {
          id: r.id,
          version: r.version,
          actor: "Supply test",
          carrier: "Test",
          tracking: "Test",
        },
        [],
      ),
    /disponible/,
  );
  r = await b.dispatch(
    {
      id: r.id,
      version: r.version,
      actor: "Supply test",
      carrier: "Test",
      tracking: "Test",
    },
    kits,
  );
  assert.equal(r.lines[0].shipped, 3);
  assert.equal(
    (await a.allocatedSerials()).filter((x) => x.requestId === r.id).length,
    3,
  );
  const scoped = [];
  await a.reconcileSource([], scoped);
  assert.equal(
    (await a.reservations()).find((x) => x.warehouseId === prefix).quantity,
    3,
  );
  r = await a.receive({
    id: r.id,
    version: r.version,
    actor: "AM test",
    kits: kits.map((k, i) => ({
      serialNumber: k.serialNumber,
      condition: i === 2 ? "MISSING" : i === 1 ? "DAMAGED" : "OK",
    })),
    extraSerialNumbers: [`${prefix}-EXTRA`],
  });
  assert.equal(r.status, "DISPUTED");
  assert.equal(r.lines[0].received, 2);
  assert.equal(r.lines[0].damaged, 1);
  r = await b.resolve({
    id: r.id,
    version: r.version,
    actor: "Supply test",
    note: "Écart pris en charge",
  });
  assert.equal(r.status, "RESOLVED");
  assert.equal(r.lines[0].received, 2);
  await a.reconcileSource([], [r.id]);
  assert.equal(
    (await a.reservations()).filter((x) => x.warehouseId === prefix).length,
    0,
  );
  assert.deepEqual(
    r.history.map((h) => h.action),
    [
      "PROPOSED",
      ...(r.id === updatedRequestId ? ["UPDATED"] : []),
      "SUBMITTED",
      "APPROVED",
      "PREPARED",
      "SHIPPED",
      "DISPUTED",
      "RESOLVED",
    ],
  );
  let fresh = await create();
  const edits = await Promise.allSettled([
    a.update(
      {
        id: fresh.id,
        version: 1,
        managerId: prefix,
        actor: "AM1",
        neededOn: "2026-12-03",
        lines: [{ productId: prefix, quantity: 2 }],
      },
      catalogue,
    ),
    b.update(
      {
        id: fresh.id,
        version: 1,
        managerId: prefix,
        actor: "AM2",
        neededOn: "2026-12-04",
        lines: [{ productId: prefix, quantity: 1 }],
      },
      catalogue,
    ),
  ]);
  assert.equal(edits.filter((e) => e.status === "fulfilled").length, 1);
  fresh = await a.get(fresh.id);
  fresh = await a.cancel(
    {
      id: fresh.id,
      version: fresh.version,
      actor: "AM test",
      note: "Annulation test",
    },
    "am",
  );
  assert.equal(fresh.status, "CANCELLED");
  const plan = {
    action: "plan-inbound",
    requestKey: `${prefix}-inbound`,
    warehouseId: prefix,
    productId: prefix,
    quantity: 10,
    expectedOn: "2026-12-05",
    reference: prefix,
    actor: "Supply test",
  };
  const inbound = await a.inbound(plan, catalogue);
  assert.equal((await b.inbound(plan, catalogue)).id, inbound.id);
  assert.equal(
    (await a.inbounds()).find((x) => x.id === inbound.id).expectedOn,
    "2026-12-05",
  );
  await b.inbound(
    {
      action: "arrive-inbound",
      id: inbound.id,
      version: 1,
      actor: "Supply test",
    },
    {},
  );
  assert.equal(
    (await a.inbounds()).find((x) => x.id === inbound.id).status,
    "ARRIVED",
  );
  assert.equal(catalogue.stock[0].quantity, 3);
  await a.close();
  assert.equal((await b.get(r.id)).status, "RESOLVED");
  console.log(
    "PostgreSQL : persistance, idempotence, concurrence, réservations, préparation, expédition, réception, écarts et approvisionnements : OK.",
  );
  assert.ok(
    Number(
      (await verify.query("SELECT count(*) n FROM supply.supply_request"))
        .rows[0].n,
    ) >= before,
  );
} finally {
  await Promise.allSettled([a.close(), b.close()]);
  // Nettoyage limité aux demandes créées par ce test ; aucune table vidée.
  if (verify._connected) {
    await verify.query("BEGIN");
    try {
      await verify.query(
        "SELECT pg_advisory_xact_lock(hashtext('ustock-supply-write'))",
      );
      for (const table of [
        "supply_receipt_extra",
        "supply_shipment_kit",
        "supply_shipment",
        "supply_history",
        "supply_line",
      ])
        await verify.query(
          `DELETE FROM supply.${table} WHERE request_id IN (SELECT id FROM supply.supply_request WHERE manager_id=$1)`,
          [prefix],
        );
      await verify.query(
        "DELETE FROM supply.supply_request WHERE manager_id=$1",
        [prefix],
      );
      await verify.query(
        "DELETE FROM supply.supply_inbound WHERE reference=$1",
        [prefix],
      );
      await verify.query("COMMIT");
    } catch (e) {
      await verify.query("ROLLBACK");
      throw e;
    }
  }
  await verify.end();
}
