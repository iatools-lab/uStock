import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { chromium } from "playwright";
import { createProductionServer } from "../server/production.mjs";
import { createAuthService } from "../server/auth.mjs";
import { hashPassword } from "../server/auth-security.mjs";
import {
  openPostgresSupplyStore,
  supplyConfiguration,
} from "../server/supply-postgres.mjs";
import { assertSupplyAction } from "../server/supply-access.mjs";

const key = `auth-ui-${randomUUID()}`,
  pool = new pg.Pool(supplyConfiguration()),
  store = openPostgresSupplyStore();
const adminId = randomUUID(),
  email = `${key}@example.org`,
  amEmail = `${key}-am@example.org`,
  pwd = "Mot de passe test Chrome 2026",
  next = "Nouveau mot de passe Chrome 2026";
const catalogue = {
  areaManagers: [{ id: key, name: "Réseau AM test" }],
  products: [{ id: key, name: "Kit test" }],
  warehouses: [],
  stock: [],
  estimates: [{ managerId: key, productId: key, stock: 0, estimatedNeed: 2 }],
};
const sent = [];
const auth = createAuthService({
  config: supplyConfiguration(),
  environment: { NODE_ENV: "development", SMTP_FROM: "test@example.org" },
  loadSheet: async () => [
    ["Nom", "Email", "Rôle"],
    ["Commercial importé", `${key}-sheet@example.org`, "commercial"],
  ],
  sendMail: async (message) => sent.push(message),
});
const database = {
  async areaManagerWorkspace(managerId) {
    if (!managerId)
      return { areaManagers: catalogue.areaManagers, chooseManager: true };
    return {
      manager: catalogue.areaManagers[0],
      areaManagers: catalogue.areaManagers,
      catalogue,
      requests: (await store.list()).filter((r) => r.managerId === managerId),
      holders: [],
      metrics: { available: { value: 0 }, deployed: { value: 0 } },
      reservations: [],
    };
  },
  async supplyAction(body, role, managerId) {
    const rows = await store.list();
    assertSupplyAction({ list: () => rows }, body, role, managerId);
    if (body.action === "create") return store.create(body, catalogue);
    return store[body.action](body, catalogue);
  },
  health: async () => {},
  close: () => store.close(),
};
const app = createProductionServer({ database, auth });
let browser;
await pool.query(
  "INSERT INTO identity.app_user(id,name,email,role,password_hash) VALUES($1,'Admin Chrome',$2,'admin',$3)",
  [adminId, email, await hashPassword(pwd)],
);
try {
  await new Promise((done) => app.server.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage(),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  async function login(address, password) {
    await page.goto(base + "/login");
    await page.getByLabel("Gmail", { exact: true }).fill(address);
    await page.getByLabel("Mot de passe", { exact: true }).fill(password);
    await page
      .getByRole("button", { name: "Se connecter", exact: true })
      .click();
  }
  await page.goto(base + "/directeur");
  await page.waitForURL("**/login");
  await login(email, pwd);
  await page.waitForURL("**/admin/users");
  await page.goto(base + "/supply-chain/signature");
  const pad = page.getByLabel("Dessiner ma signature", { exact: true });
  await pad.waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Enregistrer ma signature", exact: true })
      .isDisabled(),
    true,
  );
  assert.equal(
    await page
      .getByRole("tab", { name: "Dessiner", exact: true })
      .getAttribute("aria-selected"),
    "true",
  );
  const bounds = await pad.boundingBox();
  await page.mouse.move(bounds.x + 40, bounds.y + 80);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 170, bounds.y + 40, { steps: 12 });
  await page.mouse.move(bounds.x + 220, bounds.y + 100, { steps: 8 });
  await page.mouse.up();
  await page
    .getByRole("button", { name: "Enregistrer ma signature", exact: true })
    .click();
  await page.getByText("Signature enregistrée.", { exact: true }).waitFor();
  const adminSignature = (
    await pool.query(
      "SELECT image FROM identity.user_signature WHERE user_id=$1",
      [adminId],
    )
  ).rows[0].image;
  assert.ok(adminSignature.startsWith("data:image/png;base64,"));
  await page.goto(base + "/admin/users");
  await page
    .getByRole("button", { name: "Nouvel utilisateur", exact: true })
    .click();
  const form = page.getByRole("dialog", { name: "Nouvel utilisateur" });
  await form
    .getByLabel("Nom complet", { exact: true })
    .fill("Area manager Chrome");
  await form.getByLabel("Gmail", { exact: true }).fill(amEmail);
  await form.getByLabel("Rôle", { exact: true }).selectOption("am");
  await form
    .getByLabel("Réseau de l’Area manager", { exact: true })
    .selectOption(key);
  await form.getByLabel("Mot de passe temporaire", { exact: false }).fill(pwd);
  await form
    .getByRole("button", { name: "Enregistrer le profil", exact: true })
    .click();
  await form.waitFor({ state: "hidden" });
  await page
    .getByRole("button", { name: "Se déconnecter", exact: true })
    .click();
  await page.waitForURL("**/login");
  await login(amEmail, pwd);
  await page.waitForURL("**/change-password");
  await page.getByLabel("Nouveau mot de passe", { exact: true }).fill(next);
  await page
    .getByLabel("Confirmer le mot de passe", { exact: true })
    .fill(next);
  await page
    .getByRole("button", { name: "Enregistrer et me reconnecter", exact: true })
    .click();
  await page.waitForURL("**/login");
  await login(amEmail, next);
  await page.waitForURL("**/area-manager/dashboard");
  await page.goto(base + "/area-manager/signature");
  await page.getByLabel("Dessiner ma signature", { exact: true }).waitFor();
  assert.equal(await page.locator(".signature-preview img").count(), 0);
  await page.getByRole("tab", { name: "Importer", exact: true }).click();
  assert.equal(await pad.isVisible(), false);
  await page
    .getByLabel("Importer ma signature", { exact: true })
    .setInputFiles({
      name: "signature.png",
      mimeType: "image/png",
      buffer: Buffer.from(adminSignature.slice(22), "base64"),
    });
  await page.locator(".signature-preview img").waitFor();
  await page
    .getByRole("button", { name: "Enregistrer ma signature", exact: true })
    .click();
  await page.getByText("Signature enregistrée.", { exact: true }).waitFor();
  await page.reload();
  await page.locator(".signature-preview img").waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Enregistrer ma signature", exact: true })
      .isDisabled(),
    true,
  );
  await page.screenshot({
    path: "../exports/signature-refactor.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await page.getByRole("tab", { name: "Importer", exact: true }).click();
  await page.screenshot({
    path: "../exports/signature-refactor-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(base + "/area-manager/dashboard");
  await page
    .getByRole("heading", { name: "Actions rapides", exact: true })
    .waitFor();
  assert.equal(
    await page.getByLabel("Mon Area manager", { exact: true }).count(),
    0,
  );
  await page.getByRole("link", { name: "Mes demandes", exact: true }).click();
  await page
    .getByRole("button", { name: "Nouvelle demande", exact: true })
    .click();
  const request = page.getByRole("dialog", {
    name: "Nouvelle demande de stock",
  });
  assert.equal(
    await request.getByLabel("Votre nom", { exact: true }).count(),
    0,
  );
  assert.equal(
    await request.getByLabel("Area manager", { exact: true }).count(),
    0,
  );
  await request.getByLabel("Produit", { exact: true }).selectOption(key);
  await request.getByLabel("Quantité", { exact: true }).fill("2");
  await request
    .getByRole("button", { name: "Envoyer au commercial", exact: true })
    .click();
  await page
    .getByText("Proposition envoyée au commercial.", { exact: true })
    .waitFor();
  const {
    rows: [saved],
  } = await pool.query(
    "SELECT author,manager_id FROM supply.supply_request WHERE manager_id=$1",
    [key],
  );
  assert.equal(saved.author, "Area manager Chrome");
  assert.equal(saved.manager_id, key);
  await page.goto(base + "/commercial");
  await page.waitForURL("**/area-manager/dashboard");
  await page
    .getByRole("button", { name: "Se déconnecter", exact: true })
    .click();
  await login(email, pwd);
  await page.waitForURL("**/admin/users");
  const amRow = page.getByRole("row").filter({ hasText: amEmail });
  await amRow
    .getByRole("button", { name: "Réinitialiser le mot de passe", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirmer la réinitialisation", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByLabel("Mot de passe temporaire", { exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Fermer la demande", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Importer Google Sheets", exact: true })
    .click();
  const importer = page.getByRole("dialog", {
    name: "Importer depuis Google Sheets",
  });
  await importer
    .getByLabel("Lien du Google Sheet", { exact: true })
    .fill(
      "https://docs.google.com/spreadsheets/d/abcdefghijklmnopqrstuvwx/edit",
    );
  await importer
    .getByRole("button", { name: "Afficher l’aperçu", exact: true })
    .click();
  await importer.getByText("À créer", { exact: true }).waitFor();
  await importer
    .getByRole("button", {
      name: "Créer les comptes et envoyer les accès",
      exact: true,
    })
    .click();
  await importer
    .getByRole("heading", { name: "Résultat de l’import", exact: true })
    .waitFor();
  assert.equal(sent.length, 1);
  await page
    .getByRole("button", { name: "Fermer la demande", exact: true })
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
    "Chrome : connexion, création AM, premier mot de passe, réseau imposé, formulaire sans identité, reset et import Sheets avec e-mail simulé, mobile : OK.",
  );
} finally {
  await browser?.close();
  await app.close();
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const ids = (
      await c.query(
        "SELECT id FROM identity.app_user WHERE email=ANY($1::text[])",
        [[email, amEmail, `${key}-sheet@example.org`]],
      )
    ).rows.map((r) => r.id);
    for (const table of ["supply_history", "supply_line"])
      await c.query(
        `DELETE FROM supply.${table} WHERE request_id IN(SELECT id FROM supply.supply_request WHERE manager_id=$1)`,
        [key],
      );
    await c.query("DELETE FROM supply.supply_request WHERE manager_id=$1", [
      key,
    ]);
    await c.query(
      "DELETE FROM identity.audit WHERE actor_id=ANY($1::uuid[]) OR subject_id=ANY($1::uuid[])",
      [ids],
    );
    await c.query(
      "DELETE FROM identity.delivery WHERE user_id=ANY($1::uuid[])",
      [ids],
    );
    await c.query("DELETE FROM identity.app_user WHERE id=ANY($1::uuid[])", [
      ids,
    ]);
    await c.query("COMMIT");
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
    await pool.end();
  }
}
