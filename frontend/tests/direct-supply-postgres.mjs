import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import {
  openPostgresSupplyStore,
  supplyConfiguration,
} from "../server/supply-postgres.mjs";
const key = `direct-test-${randomUUID()}`,
  store = openPostgresSupplyStore(),
  other = openPostgresSupplyStore(),
  db = new pg.Client(supplyConfiguration());
const catalogue = {
  recipients: [
    { id: key, type: "am", name: "AM test" },
    { id: key + "-d", type: "dile", name: "DILE test" },
    { id: key + "-s", type: "shop", name: "Boutique test" },
  ],
  areaManagers: [{ id: key, name: "AM test" }],
  warehouses: [{ id: key, name: "Entrepôt test" }],
  products: [{ id: key, name: "Kit test" }],
  stock: [{ warehouseId: key, productId: key, quantity: 6 }],
};
const kits = Array.from({ length: 6 }, (_, i) => ({
  serialNumber: `${key}-KIT${i}`,
  warehouseId: key,
  productId: key,
}));
const body = {
  requestKey: key,
  recipientType: "am",
  recipientId: key,
  warehouseId: key,
  actor: "Supply test",
  signatureImage: "signature-supply-snapshot",
  lines: [{ productId: key, quantity: 2 }],
};
try {
  await db.connect();
  let first = await store.directSend(body, catalogue, kits);
  assert.equal(first.status, "SHIPPED");
  assert.equal(first.senderSignature, "signature-supply-snapshot");
  assert.equal(first.lines[0].sent, 2);
  assert.equal((await other.directSend(body, catalogue, kits)).id, first.id);
  assert.equal(
    (await store.directReservations()).find((r) => r.warehouseId === key)
      .quantity,
    2,
  );
  assert.equal(
    (await store.reservations()).find((r) => r.warehouseId === key).quantity,
    2,
  );
  await assert.rejects(
    () =>
      store.directReceive(
        {
          id: first.id,
          version: 1,
          actor: "Autre",
          lines: [{ productId: key, quantity: 2 }],
        },
        { type: "am", id: "OTHER" },
      ),
    (e) => e.status === 403,
  );
  await assert.rejects(
    () =>
      store.directReceive(
        {
          id: first.id,
          version: 1,
          actor: "AM",
          lines: [{ productId: key, quantity: 1 }],
        },
        { type: "am", id: key },
      ),
    /écarts/,
  );
  assert.equal(
    (await store.directList({ type: "am", id: key }))[0].status,
    "SHIPPED",
  );
  first = await store.directReceive(
    {
      id: first.id,
      version: 1,
      actor: "AM",
      note: "1 kit manquant",
      signatureImage: "signature-am-snapshot",
      lines: [{ productId: key, quantity: 1 }],
    },
    { type: "am", id: key },
  );
  assert.equal(first.status, "DISPUTED");
  assert.equal(first.receiverSignature, "signature-am-snapshot");
  assert.equal(first.senderSignature, "signature-supply-snapshot");
  assert.equal(first.lines[0].received, 1);
  await assert.rejects(
    () =>
      store.directReceive(
        {
          id: first.id,
          version: 1,
          actor: "AM",
          lines: [{ productId: key, quantity: 2 }],
        },
        { type: "am", id: key },
      ),
    (e) => e.status === 409,
  );
  const d = await store.directSend(
    {
      ...body,
      requestKey: key + "d",
      recipientType: "dile",
      recipientId: key + "-d",
    },
    catalogue,
    kits,
  );
  const s = await store.directSend(
    {
      ...body,
      requestKey: key + "s",
      recipientType: "shop",
      recipientId: key + "-s",
    },
    catalogue,
    kits,
  );
  assert.equal(
    (await store.directList({ type: "dile", id: key + "-d" })).length,
    1,
  );
  assert.equal(
    (
      await store.directReceive(
        {
          id: d.id,
          version: 1,
          actor: "DILE",
          lines: [{ productId: key, quantity: 2 }],
        },
        { type: "dile", id: key + "-d" },
      )
    ).status,
    "RECEIVED",
  );
  assert.equal(
    (
      await store.directReceive(
        {
          id: s.id,
          version: 1,
          actor: "Boutique",
          lines: [{ productId: key, quantity: 3 }],
          note: "1 kit supplémentaire",
        },
        { type: "shop", id: key + "-s" },
      )
    ).status,
    "DISPUTED",
  );
  await assert.rejects(
    () =>
      store.directSend({ ...body, requestKey: key + "over" }, catalogue, kits),
    (e) => e.status === 409,
  );
  assert.equal(
    (await store.allocatedSerials()).filter((k) =>
      k.serialNumber.startsWith(key),
    ).length,
    6,
  );
  const saved = await store.directList();
  await store.directReconcile([], []);
  assert.equal(
    (await store.directReservations()).find((r) => r.warehouseId === key)
      .quantity,
    6,
  );
  await store.directReconcile(
    [],
    saved.filter((s) => s.recipientId.startsWith(key)).map((s) => s.id),
  );
  assert.equal(
    (await store.directReservations()).filter((r) => r.warehouseId === key)
      .length,
    0,
  );
  assert.equal(catalogue.stock[0].quantity, 6);
  // Une demande validée transfère sa réservation, sans doubler le stock retenu.
  const linkedCatalogue = {
    ...catalogue,
    stock: [{ warehouseId: key, productId: key, quantity: 2 }],
  };
  const newKits = [0, 1].map((i) => ({
    serialNumber: `${key}-LINK${i}`,
    warehouseId: key,
    productId: key,
  }));
  let request = await store.create(
    {
      requestKey: key + "-request",
      managerId: key,
      actor: "AM",
      neededOn: "2026-12-01",
      lines: [{ productId: key, quantity: 1 }],
    },
    linkedCatalogue,
  );
  request = await store.transmit({
    action: "transmit",
    id: request.id,
    version: request.version,
    actor: "Commercial",
    lines: [{ productId: key, quantity: 1 }],
  });
  await assert.rejects(
    () =>
      store.directSend(
        { ...body, requestKey: key + "-early", requestId: request.id },
        linkedCatalogue,
        newKits,
      ),
    (e) => e.status === 409,
  );
  await assert.rejects(
    () =>
      store.review(
        {
          id: request.id,
          version: request.version,
          actor: "Supply",
          action: "approve",
          warehouseId: key,
          lines: [{ productId: key, quantity: 3 }],
        },
        linkedCatalogue,
      ),
    (e) => e.status === 409,
  );
  request = await store.review(
    {
      id: request.id,
      version: request.version,
      actor: "Supply",
      action: "approve",
      warehouseId: key,
      lines: body.lines,
    },
    linkedCatalogue,
  );
  const linkedBody = {
    ...body,
    requestKey: key + "-linked",
    requestId: request.id,
  };
  await assert.rejects(
    () =>
      store.directSend(
        { ...linkedBody, recipientType: "shop", recipientId: key + "-s" },
        linkedCatalogue,
        newKits,
      ),
    (e) => e.status === 409,
  );
  await assert.rejects(
    () =>
      store.directSend(
        { ...linkedBody, lines: [{ productId: key, quantity: 1 }] },
        linkedCatalogue,
        newKits,
      ),
    (e) => e.status === 409,
  );
  // Un échec d'allocation ne doit ni expédier ni libérer la demande.
  await assert.rejects(
    () => store.directSend(linkedBody, linkedCatalogue, []),
    (e) => e.status === 409,
  );
  assert.equal((await store.get(request.id)).status, "APPROVED");
  assert.equal(
    (await store.reservations()).find((r) => r.warehouseId === key).quantity,
    2,
  );
  const simultaneous = await Promise.allSettled([
    store.directSend(linkedBody, linkedCatalogue, newKits),
    other.directSend(
      { ...linkedBody, requestKey: key + "-duplicate" },
      linkedCatalogue,
      newKits,
    ),
  ]);
  assert.equal(simultaneous.filter((r) => r.status === "fulfilled").length, 1);
  const linked = simultaneous.find((r) => r.status === "fulfilled").value;
  assert.equal(linked.requestId, request.id);
  assert.equal(
    (await store.reservations()).find((r) => r.warehouseId === key).quantity,
    2,
  );
  const shipped = await store.get(request.id);
  assert.equal(shipped.status, "SHIPPED");
  assert.equal(shipped.directShipmentId, linked.id);
  assert.equal(shipped.lines[0].shipped, 2);
  await store.directReceive(
    {
      id: linked.id,
      version: linked.version,
      actor: "AM",
      lines: [{ productId: key, quantity: 1 }],
      note: "1 kit manquant",
    },
    { type: "am", id: key },
  );
  const received = await store.get(request.id);
  assert.equal(received.status, "DISPUTED");
  assert.equal(received.lines[0].received, 1);
  assert.deepEqual(
    received.history.slice(-2).map((h) => h.action),
    ["SHIPPED", "DISPUTED"],
  );
  console.log(
    "Approvisionnement PostgreSQL local : AM, DILE, boutique, réception conforme ou avec écarts, idempotence, périmètre et réservation unique : OK.",
  );
} finally {
  await Promise.all([store.close(), other.close()]);
  await db.query("BEGIN");
  try {
    for (const table of ["direct_history", "direct_kit", "direct_line"])
      await db.query(
        `DELETE FROM supply.${table} WHERE shipment_id IN(SELECT id FROM supply.direct_shipment WHERE warehouse_id=$1)`,
        [key],
      );
    await db.query("DELETE FROM supply.direct_shipment WHERE warehouse_id=$1", [
      key,
    ]);
    for (const table of ["supply_history", "supply_line"])
      await db.query(
        `DELETE FROM supply.${table} WHERE request_id IN (SELECT id FROM supply.supply_request WHERE manager_id=$1)`,
        [key],
      );
    await db.query("DELETE FROM supply.supply_request WHERE manager_id=$1", [
      key,
    ]);
    await db.query("COMMIT");
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  } finally {
    await db.end();
  }
}
