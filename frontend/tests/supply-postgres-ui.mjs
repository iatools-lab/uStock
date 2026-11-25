import { fixtureAuth } from "./auth-fixture.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { chromium } from "playwright";
import {
  openPostgresSupplyStore,
  supplyConfiguration,
} from "../server/supply-postgres.mjs";
import { assertSupplyAction } from "../server/supply-access.mjs";
import { createProductionServer } from "../server/production.mjs";

const key = `test-ui-pg-${randomUUID()}`;
const catalogue = {
  areaManagers: [{ id: key, name: "Area manager test PostgreSQL" }],
  products: [{ id: key, name: "Kit test PostgreSQL" }],
  warehouses: [{ id: key, name: "Entrepôt test PostgreSQL" }],
  stock: [{ warehouseId: key, productId: key, quantity: 3 }],
  estimates: [{ managerId: key, productId: key, stock: 0, estimatedNeed: 2 }],
};
const kits = [1, 2].map((n) => ({
  serialNumber: `${key}-KIT${n}`,
  productId: key,
  warehouseId: key,
}));
const store = openPostgresSupplyStore(),
  verify = new pg.Client(supplyConfiguration());
const own = async () => (await store.list()).filter((r) => r.managerId === key);
const database = {
  directWorkspace: async () => ({ shipments: [] }),
  async supplyWorkspace() {
    return {
      catalogue,
      requests: await own(),
      reservations: await store.reservations(),
      inbounds: await store.inbounds(),
    };
  },
  async areaManagerWorkspace(managerId) {
    return {
      manager: catalogue.areaManagers[0],
      areaManagers: catalogue.areaManagers,
      catalogue,
      requests: managerId === key ? await own() : [],
      holders: [],
      reservations: [],
      metrics: { available: { value: 0 }, deployed: { value: 0 } },
    };
  },
  async supplyKitOptions() {
    return { kits };
  },
  async supplyAction(body, role, managerId) {
    const rows = await own();
    assertSupplyAction({ list: () => rows }, body, role, managerId);
    if (body.action === "create") return store.create(body, catalogue);
    if (body.action === "update") return store.update(body, catalogue);
    if (["transmit", "reject-proposal"].includes(body.action))
      return store.transmit(body);
    if (["approve", "reject"].includes(body.action))
      return store.review(body, catalogue);
    if (body.action === "cancel") return store.cancel(body, role);
    if (["prepare", "dispatch"].includes(body.action))
      return store[body.action](body, kits);
    return store[body.action](body);
  },
  health: async () => {},
  close: () => store.close(),
};
const app = createProductionServer({ auth: fixtureAuth(), database });
let browser;
async function status(expected) {
  const { rows } = await verify.query(
    "SELECT id,status FROM supply.supply_request WHERE manager_id=$1",
    [key],
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, expected);
  return rows[0].id;
}
try {
  await verify.connect();
  await new Promise((done) => app.server.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage(),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${base}/area-manager/besoins?managerId=${key}`);
  await page
    .getByRole("button", { name: "Nouvelle demande", exact: true })
    .click();
  await page.getByLabel("Produit", { exact: true }).selectOption(key);
  await page.getByLabel("Quantité", { exact: true }).fill("2");
  await page
    .getByRole("button", { name: "Envoyer au commercial", exact: true })
    .click();
  await page
    .getByText("Proposition envoyée au commercial.", { exact: true })
    .waitFor();
  const id = await status("PROPOSED");
  await page.reload();
  await page.getByRole("button", { name: "Modifier", exact: true }).waitFor();
  await page.goto(`${base}/commercial`);
  await page.getByRole("button", { name: "Vérifier", exact: true }).click();
  await page
    .getByRole("button", { name: "Transmettre à la supply chain", exact: true })
    .click();
  await page
    .getByText("Demande transmise à la supply chain.", { exact: true })
    .waitFor();
  await status("SUBMITTED");
  await page.goto(`${base}/supply-chain`);
  await page.getByRole("button", { name: "Traiter", exact: true }).click();
  const validatedQuantity = page.getByLabel("Quantité validée Kit test PostgreSQL", { exact: true });
  assert.equal(await validatedQuantity.getAttribute("max"), "3");
  await validatedQuantity.fill("3");
  assert.equal(await validatedQuantity.evaluate((input) => input.checkValidity()), true);
  await validatedQuantity.fill("4");
  assert.equal(await validatedQuantity.evaluate((input) => input.checkValidity()), false);
  await validatedQuantity.fill("2");
  await page
    .getByRole("button", { name: "Valider les quantités", exact: true })
    .click();
  await page
    .getByText(
      "Demande validée. Les quantités sont réservées dans l’application.",
      { exact: true },
    )
    .waitFor();
  await status("APPROVED");
  await page.goto(`${base}/supply-chain/preparation`);
  await page.getByRole("button", { name: "Approvisionner", exact: true }).click();
  for (const k of kits)
    await page.getByLabel(k.serialNumber, { exact: true }).check();
  await page.getByRole("button", { name: "Confirmer", exact: true }).click();
  await page.getByText("Les kits sont préparés.", { exact: true }).waitFor();
  await status("PREPARED");
  await page.getByRole("tab", { name: "Prêtes", exact: true }).click();
  await page.getByRole("button", { name: "Expédier", exact: true }).click();
  await page.getByLabel("Transporteur", { exact: true }).fill("Transport test");
  await page.getByLabel("Référence d’expédition", { exact: true }).fill(key);
  await page.getByRole("button", { name: "Confirmer", exact: true }).click();
  await page.getByText("Expédition enregistrée.", { exact: true }).waitFor();
  await status("SHIPPED");
  await page.goto(
    `${base}/area-manager/livraisons?managerId=${key}&tab=confirm`,
  );
  await page
    .getByRole("button", { name: "Confirmer la réception", exact: true })
    .click();
  await page.getByRole("button", { name: "Confirmer", exact: true }).click();
  await page.getByText("Réception enregistrée.", { exact: true }).waitFor();
  await status("RECEIVED");
  const { rows } = await verify.query(
    "SELECT count(*)::int n FROM supply.supply_history WHERE request_id=$1",
    [id],
  );
  assert.equal(rows[0].n, 6);
  await page.goto(`${base}/area-manager/dashboard?managerId=${key}`);
  await page
    .getByRole("heading", { name: "Mes raccourcis", exact: true })
    .waitFor();
  assert.equal(await page.locator(".overview-metric").count(), 4);
  assert.deepEqual(errors, []);
  console.log(
    "Chrome + PostgreSQL : proposition AM → commercial → supply → préparation → expédition → réception, persistance après rechargement et résumé : OK.",
  );
} finally {
  await browser?.close();
  await app.close();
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
        `DELETE FROM supply.${table} WHERE request_id IN(SELECT id FROM supply.supply_request WHERE manager_id=$1)`,
        [key],
      );
    await verify.query(
      "DELETE FROM supply.supply_request WHERE manager_id=$1",
      [key],
    );
    await verify.query("COMMIT");
  } catch (e) {
    await verify.query("ROLLBACK");
    throw e;
  }
  await verify.end();
}
