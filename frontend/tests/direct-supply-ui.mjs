import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { chromium } from "playwright";
import { createProductionServer } from "../server/production.mjs";
import { fixtureAuth } from "./auth-fixture.mjs";
import { queryStock } from "../server/queries/stock-query.mjs";
import { client as stockClient } from "./director-data.mjs";
import {
  openPostgresSupplyStore,
  supplyConfiguration,
} from "../server/supply-postgres.mjs";
const key = `direct-ui-${randomUUID()}`,
  store = openPostgresSupplyStore(),
  db = new pg.Client(supplyConfiguration());
const recipients = [
  { id: key, type: "am", name: "Area manager test" },
  { id: key + "-d", type: "dile", name: "DILE test" },
  { id: key + "-s", type: "shop", name: "Boutique test" },
];
const catalogue = {
  recipients,
  warehouses: [{ id: key, name: "Entrepôt test" }],
  areaManagers: [{ id: key, name: "Area manager test" }],
  products: [{ id: key, name: "Kit test" }],
  stock: [{ warehouseId: key, productId: key, quantity: 8 }],
  estimates: [],
};
const kits = Array.from({ length: 8 }, (_, i) => ({
  serialNumber: `${key}-${i}`,
  productId: key,
  warehouseId: key,
}));
const database = {
  async areaManagerWorkspace(managerId) {
    const stockSnapshot = await queryStock(
      stockClient,
      new URLSearchParams({ role: "dg", view: "stock", level: "holderId" }),
    );
    return {
      stockSnapshot,
      manager: catalogue.areaManagers[0],
      areaManagers: catalogue.areaManagers,
      catalogue: {
        ...catalogue,
        shopEstimates: [
          {
            shopId: "SHOP1",
            shopName: "Point relais test",
            productId: key,
            productName: "Kit test",
            stock: 1,
            estimatedNeed: 8,
          },
          {
            shopId: "SHOP2",
            shopName: "Boutique sans besoin",
            productId: key,
            productName: "Kit test",
            stock: 30,
            estimatedNeed: 0,
          },
        ],
      },
      requests: (await store.list()).filter((r) => r.managerId === managerId),
      shipments: await store.directList({ type: "am", id: managerId }),
      holders: stockSnapshot.territories.rows,
      reservations: [],
      metrics: { available: { value: 0 }, deployed: { value: 0 } },
    };
  },
  async supplyWorkspace() {
    return {
      catalogue,
      requests: (await store.list()).filter((r) => r.managerId === key),
      reservations: await store.reservations(),
      inbounds: [],
    };
  },
  async directWorkspace({ sender, scope }) {
    return sender
      ? {
          catalogue,
          requests: (await store.list()).filter(
            (r) => r.managerId === key && r.status === "APPROVED",
          ),
          shipments: (await store.directList()).filter(
            (s) => s.warehouseId === key,
          ),
          reservations: await store.reservations(),
        }
      : {
          recipients,
          shipments: scope.id ? await store.directList(scope) : [],
        };
  },
  directAction: (body, { sender, scope }) =>
    sender
      ? store.directSend(body, catalogue, kits)
      : store.directReceive(body, scope),
  health: async () => {},
  close: () => store.close(),
};
const app = createProductionServer({ database, auth: fixtureAuth() });
let browser;
try {
  await db.connect();
  const lines = [{ productId: key, quantity: 2 }];
  let request = await store.create(
    {
      requestKey: key + "-request",
      managerId: key,
      actor: "AM",
      neededOn: "2026-12-01",
      lines,
    },
    catalogue,
  );
  request = await store.transmit({
    action: "transmit",
    id: request.id,
    version: request.version,
    actor: "Commercial",
    lines,
  });
  request = await store.review(
    {
      id: request.id,
      version: request.version,
      actor: "Supply",
      action: "approve",
      warehouseId: key,
      lines,
    },
    catalogue,
  );
  await new Promise((done) => app.server.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage(),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const [index, recipient] of recipients.entries()) {
    await page.goto(base + "/supply-chain/approvisionnement");
    await page
      .getByRole("button", { name: "Approvisionner", exact: true })
      .click();
    const form = page.getByRole("dialog", { name: "Nouvel approvisionnement" });
    await form
      .getByLabel("Type de destinataire", { exact: true })
      .selectOption(recipient.type);
    await form
      .getByLabel("Destinataire", { exact: true })
      .selectOption(recipient.id);
    await form.getByLabel("Produit 1", { exact: true }).selectOption(key);
    await form.getByLabel("Quantité 1", { exact: true }).fill("2");
    await form
      .getByRole("button", { name: "Envoyer l’expédition", exact: true })
      .click();
    await form.waitFor({ state: "hidden" });
    await page.getByText("Expédition envoyée.", { exact: true }).waitFor();
    if (index === 0) {
      await page.locator(".filter-trigger").click();
      await page
        .getByLabel("Type de destinataire à filtrer", { exact: true })
        .selectOption("shop");
      assert.ok(
        (await page.locator(".direct-supply tbody").innerText()).includes(
          "Aucune expédition",
        ),
      );
      assert.equal(
        (
          await page.locator(".overview-metric strong").first().innerText()
        ).replace(/\s/g, ""),
        "0",
      );
      await page
        .getByRole("button", { name: "Réinitialiser", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Fermer les filtres", exact: true })
        .click();
    }
    const sentDownload = page.waitForEvent("download");
    await page
      .getByRole("button", {
        name: "Télécharger le bon de livraison",
        exact: true,
      })
      .first()
      .click();
    const sentFile = await sentDownload;
    assert.ok(sentFile.suggestedFilename().endsWith(".pdf"));
    assert.equal(
      (await readFile(await sentFile.path())).subarray(0, 4).toString(),
      "%PDF",
    );
    await page.goto(base + "/receptions");
    await page
      .getByLabel("Destinataire à consulter", { exact: true })
      .selectOption(`${recipient.type}:${recipient.id}`);
    await page
      .getByRole("button", { name: "Confirmer la réception", exact: true })
      .click();
    const receipt = page.getByRole("dialog", {
      name: "Confirmer la réception",
    });
    await receipt
      .getByLabel("Reçu Kit test", { exact: true })
      .fill(index === 1 ? "1" : "2");
    if (index === 1) {
      assert.equal(
        await receipt
          .getByRole("button", { name: "Valider avec les écarts", exact: true })
          .isDisabled(),
        true,
      );
      await receipt
        .getByLabel("Écarts constatés", { exact: true })
        .fill("1 kit manquant");
      await receipt
        .getByRole("button", { name: "Valider avec les écarts", exact: true })
        .click();
    } else
      await receipt
        .getByRole("button", { name: "Valider — tout est OK", exact: true })
        .click();
    await receipt.waitFor({ state: "hidden" });
    await page.getByText("Réception enregistrée.", { exact: true }).waitFor();
    const saved = (
      await store.directList({ type: recipient.type, id: recipient.id })
    )[0];
    assert.equal(saved.status, index === 1 ? "DISPUTED" : "RECEIVED");
  }
  await page.goto(base + "/supply-chain?tab=approved");
  assert.deepEqual(
    await page
      .locator('.sidebar__nav a[href^="/supply-chain"]')
      .allTextContents(),
    [
      "Résumé",
      "Demandes",
      "Approvisionnements",
      "Stock disponible",
      "Ma signature",
    ],
  );
  await page
    .getByRole("button", { name: "Approvisionner", exact: true })
    .click();
  const linkedForm = page.getByRole("dialog", {
    name: "Nouvel approvisionnement",
  });
  await linkedForm.waitFor();
  assert.equal(
    await linkedForm.getByLabel("Destinataire", { exact: true }).inputValue(),
    key,
  );
  assert.equal(
    await linkedForm.getByLabel("Produit 1", { exact: true }).inputValue(),
    key,
  );
  assert.equal(
    await linkedForm.getByLabel("Quantité 1", { exact: true }).inputValue(),
    "2",
  );
  assert.equal(
    await linkedForm.getByLabel("Destinataire", { exact: true }).isDisabled(),
    true,
  );
  await linkedForm
    .getByRole("button", { name: "Envoyer l’expédition", exact: true })
    .click();
  await linkedForm.waitFor({ state: "hidden" });
  assert.equal((await store.get(request.id)).status, "SHIPPED");
  await page.goto(base + "/receptions");
  await page
    .getByLabel("Destinataire à consulter", { exact: true })
    .selectOption(`am:${key}`);
  await page
    .getByRole("button", { name: "Confirmer la réception", exact: true })
    .click();
  const linkedReceipt = page.getByRole("dialog", {
    name: "Confirmer la réception",
  });
  await linkedReceipt.getByLabel("Reçu Kit test", { exact: true }).fill("2");
  await linkedReceipt
    .getByRole("button", { name: "Valider — tout est OK", exact: true })
    .click();
  await linkedReceipt.waitFor({ state: "hidden" });
  assert.equal((await store.get(request.id)).status, "RECEIVED");
  await page.goto(base + "/area-manager/livraisons?managerId=" + key);
  await page
    .getByRole("heading", { name: "Mes réceptions", exact: true })
    .waitFor();
  await page.locator(".direct-supply tbody tr").first().waitFor();
  assert.deepEqual(
    await page
      .locator('.sidebar__nav a[href^="/area-manager"]')
      .allTextContents(),
    ["Résumé", "Mon stock", "Mes demandes", "Mes réceptions", "Ma signature"],
  );
  assert.equal(await page.locator(".direct-supply tbody tr").count(), 2);
  assert.equal(await page.locator(".overview-metric").count(), 4);
  const receivedDownload = page.waitForEvent("download");
  await page
    .getByRole("button", {
      name: "Télécharger le bon de livraison",
      exact: true,
    })
    .first()
    .click();
  const receivedFile = await receivedDownload;
  assert.equal(
    (await readFile(await receivedFile.path())).subarray(0, 4).toString(),
    "%PDF",
  );
  const statuses = page.getByRole("tablist", { name: "État des expéditions" });
  assert.equal(await statuses.getByRole("tab").count(), 7);
  await statuses
    .getByRole("tab", { name: "À réceptionner", exact: true })
    .click();
  assert.ok(
    (await page.locator(".direct-supply tbody").innerText()).includes(
      "Aucune expédition",
    ),
  );
  await statuses
    .getByRole("tab", { name: "Réceptionnées", exact: true })
    .click();
  assert.equal(await page.locator(".direct-supply tbody tr").count(), 2);
  await statuses
    .getByRole("tab", { name: "Réceptionnées", exact: true })
    .press("Home");
  assert.equal(
    await statuses
      .getByRole("tab", { name: "Toutes", exact: true })
      .getAttribute("aria-selected"),
    "true",
  );
  assert.ok(
    await statuses
      .getByRole("tab", { name: "Toutes", exact: true })
      .evaluate((button) => button.getBoundingClientRect().width < 120),
  );
  await page.goto(base + "/area-manager?managerId=" + key);
  await page.getByRole("tablist", { name: "Onglets du module" }).waitFor();
  assert.deepEqual(
    await page
      .getByRole("tablist", { name: "Onglets du module" })
      .getByRole("tab")
      .allTextContents(),
    ["Par produit", "Par détenteur"],
  );
  await page.getByRole("tab", { name: "Par détenteur", exact: true }).click();
  assert.equal(await page.locator(".national-summary").count(), 0);
  assert.equal(await page.locator(".stock-breadcrumbs").count(), 0);
  assert.equal(
    await page.locator(".national-stock .distribution-heading").count(),
    0,
  );
  assert.equal(await page.locator(".national-stock input").count(), 0);
  const navSearch = page
    .locator(".topbar")
    .getByRole("searchbox", { name: "Rechercher une demande" });
  await navSearch.fill("aucun détenteur trouvé");
  assert.equal(await page.locator(".territory-card").count(), 0);
  await page
    .getByRole("button", { name: "Effacer la recherche", exact: true })
    .click();
  assert.equal(await navSearch.inputValue(), "");
  assert.equal(
    await navSearch.evaluate((input) => document.activeElement === input),
    true,
  );
  await page
    .locator(".territory-card--unassigned .territory-mix-button")
    .click();
  await page.getByRole("dialog").waitFor();
  assert.equal(await page.getByRole("dialog").locator("tbody tr").count(), 2);
  await page.getByRole("button", { name: "Fermer le mix produit" }).click();
  await page.goto(base + "/area-manager/besoins?tab=propose&managerId=" + key);
  await page
    .getByRole("heading", { name: "Besoins par boutique et point relais" })
    .waitFor();
  assert.equal(await page.locator(".supply-table tbody tr").count(), 1);
  assert.ok(
    (await page.locator(".supply-table tbody").innerText()).includes(
      "Point relais test",
    ),
  );
  assert.ok(
    !(await page.locator(".supply-table tbody").innerText()).includes(
      "Boutique sans besoin",
    ),
  );
  await page.locator(".filter-trigger").click();
  assert.equal(
    await page.getByLabel("Area manager", { exact: true }).count(),
    0,
  );
  await page
    .getByLabel("Boutique / point relais", { exact: true })
    .selectOption("SHOP2");
  await page
    .getByText(
      "Aucun besoin positif identifié pour les boutiques de votre réseau.",
      { exact: true },
    )
    .waitFor();
  await page
    .getByRole("button", { name: "Réinitialiser", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Fermer les filtres", exact: true })
    .click();
  await page.goto(base + "/commercial");
  await page.locator(".filter-trigger").click();
  await page.getByLabel("Area manager", { exact: true }).selectOption(key);
  await page.getByLabel("Produit", { exact: true }).selectOption(key);
  assert.equal(await page.getByLabel("Entrepôt", { exact: true }).count(), 0);
  await page
    .getByRole("button", { name: "Réinitialiser", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Fermer les filtres", exact: true })
    .click();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  assert.deepEqual(errors, []);
  console.log(
    "Chrome + PostgreSQL local : envoi AM/DILE/Boutique, réception conforme, écart obligatoire et mobile : OK.",
  );
} finally {
  await browser?.close();
  if (app.server.listening) await app.close();
  else await store.close();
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
