import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createProductionServer } from "../server/production.mjs";
import { fixtureAuth } from "./auth-fixture.mjs";
import { queryStock } from "../server/queries/stock-query.mjs";
import { client } from "./director-data.mjs";

const catalogue = {
  areaManagers: [{ id: "AM", name: "Area manager du réseau de démonstration" }],
  products: [{ id: "P", name: "Kit complet SunShine Spark" }],
  warehouses: [{ id: "W", name: "Entrepôt principal" }],
  stock: [{ warehouseId: "W", productId: "P", quantity: 120 }],
  estimates: [{ managerId: "AM", productId: "P", stock: 4, estimatedNeed: 20 }],
  shopEstimates: [],
};
const requests = [
  {
    id: "request-12345678",
    managerId: "AM",
    managerName: catalogue.areaManagers[0].name,
    status: "APPROVED",
    version: 1,
    author: "Commercial test",
    warehouseId: "W",
    warehouseName: "Entrepôt principal",
    neededOn: "2026-11-25",
    createdAt: "2026-11-01T10:00:00Z",
    updatedAt: "2026-11-01T10:00:00Z",
    lines: [
      {
        productId: "P",
        productName: catalogue.products[0].name,
        requested: 10,
        approved: 10,
      },
    ],
    history: [],
  },
];
const workspace = { catalogue, requests, reservations: [], inbounds: [] };
const baseAuth = fixtureAuth();
const auth = {
  ...baseAuth,
  async handle(req, res) {
    const path = new URL(req.url, "http://localhost").pathname;
    if (path === "/api/signature" || path === "/api/users") {
      req.auth = { user: { role: "admin" } };
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify(
          path === "/api/signature" ? { image: null } : { users: [] },
        ),
      );
      return true;
    }
    return baseAuth.handle(req, res);
  },
};
const database = {
  salesObjectivesWorkspace: async()=>({participants:[],rows:[],targets:[],history:[],zones:[]}),
  snapshot: (params) => queryStock(client, params),
  supplyWorkspace: async () => workspace,
  async areaManagerWorkspace(id) {
    return {
      ...workspace,
      manager: { id: "AM", name: catalogue.areaManagers[0].name },
      areaManagers: catalogue.areaManagers,
      holders: [],
      metrics: { available: { value: 4 }, deployed: { value: 20 } },
      stockSnapshot: await queryStock(
        client,
        new URLSearchParams({ role: "dg", view: "stock", level: "holderId" }),
      ),
    };
  },
  directWorkspace: async () => ({
    catalogue: {
      ...catalogue,
      recipients: [
        { id: "AM", type: "am", name: catalogue.areaManagers[0].name },
      ],
    },
    requests,
    shipments: [],
    reservations: [],
  }),
  health: async () => {},
  close: async () => {},
};
const app = createProductionServer({ database, auth });
let browser;
try {
  await new Promise((done) => app.server.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage(),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const routes = [
    "/directeur/stock-national",
    "/commercial/dashboard",
    "/supply-chain/dashboard",
    "/area-manager/dashboard?managerId=AM",
    "/commercial",
    "/commercial/stock",
    "/supply-chain/approvisionnement",
    "/supply-chain/stock",
    "/area-manager?managerId=AM",
    "/area-manager/besoins?managerId=AM",
    "/area-manager/livraisons?managerId=AM",
    "/area-manager/signature",
    "/admin/users",
  ];
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    for (const route of routes) {
      await page.goto(base + route);
      await page.locator(".topbar h1").waitFor();
      if (!route.includes("signature") && !route.includes("/admin/users"))
        await page.locator(".topbar .navbar-search input").waitFor();
      if (route.includes("signature"))
        await page
          .getByLabel("Dessiner ma signature", { exact: true })
          .waitFor();
      else if (route.includes("/admin/users"))
        await page
          .getByRole("button", { name: "Nouvel utilisateur", exact: true })
          .waitFor();
      else if (route.includes("/stock"))
        await page.locator(".national-summary").waitFor();
      else if (
        route.includes("approvisionnement") ||
        route.includes("livraisons")
      )
        await page.locator(".direct-supply table").waitFor();
      else await page.locator(".overview-kpis").waitFor();
      if(route.includes('/dashboard')){
        await page.locator('.operational-summary-charts').first().waitFor();
        assert.equal(await page.locator('.operational-summary-charts').first().locator('.chart-frame').count(),2);
        assert.equal(await page.locator('.supply-role-switch').count(),0);
        await page.getByRole('heading',{name:'Actions rapides'}).waitFor();
      }
      if(width===390&&['/commercial','/supply-chain/approvisionnement','/area-manager/besoins?managerId=AM'].includes(route)){
        const card=page.locator('.overview-kpis .kpi-mix-card').first();await card.waitFor();await card.click();await page.getByRole('dialog').waitFor();
        await page.getByRole('button',{name:'Fermer le mix produit'}).click();
      }
      const layout = await page.evaluate(() => {
        const header = document.querySelector(".topbar"),
          tools = header.querySelector(".navbar-tools"),
          title = header.querySelector("h1"),
          hr = header.getBoundingClientRect(),
          tr = title.getBoundingClientRect(),
          input = header.querySelector(".navbar-search");
        return {
          overflow: document.documentElement.scrollWidth > innerWidth,
          overflowing: [...document.querySelectorAll('.main-content *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,12).map(e=>e.className),
          headerLeft: hr.left,
          headerRight: hr.right,
          titleRight: tr.right,
          toolsLeft: tools?.getBoundingClientRect().left,
          toolsTop: tools?.getBoundingClientRect().top,
          titleBottom: tr.bottom,
          searchHeight: input?.getBoundingClientRect().height,
          searchWidth: input?.getBoundingClientRect().width,
          primary: header.querySelectorAll(".supply-primary").length,
          bodySearch:
            document.querySelectorAll(".main-content .navbar-search").length -
            header.querySelectorAll(".navbar-search").length,
        };
      });
      assert.equal(layout.overflow, false, `${width} ${route} body overflow ${JSON.stringify(layout.overflowing)}`);
      assert.ok(
        layout.headerLeft >= -1 && layout.headerRight <= width + 1,
        `${width} ${route} navbar bounds`,
      );
      assert.equal(
        layout.primary,
        0,
        `${width} ${route} page action in navbar`,
      );
      assert.equal(layout.bodySearch, 0, `${width} ${route} duplicate search`);
      if (layout.searchHeight) {
        assert.ok(
          layout.searchHeight <= 36,
          `${width} ${route} search too tall`,
        );
        assert.ok(
          layout.searchWidth <= 331,
          `${width} ${route} search too wide`,
        );
      }
      if (width <= 760 && layout.toolsTop)
        assert.ok(
          layout.toolsTop >= layout.titleBottom,
          `${width} ${route} tools overlap title`,
        );
      if (width <= 760) {
        assert.equal(
          await page
            .getByRole("button", { name: "Se déconnecter", exact: true })
            .isVisible(),
          true,
        );
        const bottom = await page.locator(".sidebar").boundingBox();
        assert.ok(
          bottom.y + bottom.height <= 850.5,
          `${width} ${route} mobile nav out of screen`,
        );
      }
      if (route.startsWith("/area-manager/besoins")) {
        await page
          .getByRole("button", { name: "Nouvelle demande", exact: true })
          .waitFor();
        assert.equal(
          await page
            .locator(".workspace-page-actions")
            .getByRole("button", { name: "Nouvelle demande", exact: true })
            .count(),
          1,
        );
        if (width === 320) {
          await page
            .getByRole("button", { name: "Nouvelle demande", exact: true })
            .click();
          await page.getByRole("dialog").waitFor();
          assert.ok(
            await page
              .getByRole("dialog")
              .evaluate((d) => d.getBoundingClientRect().width <= innerWidth),
          );
          await page
            .getByRole("button", {
              name: "Fermer la nouvelle demande",
              exact: true,
            })
            .click();
        }
      }
      if (width === 390 && route === "/supply-chain/approvisionnement")
        await page.screenshot({
          path: "../exports/responsive-supply-mobile.png",
          fullPage: true,
        });
      if (width === 1440 && route.startsWith("/area-manager/besoins"))
        await page.screenshot({
          path: "../exports/responsive-am-desktop.png",
          fullPage: true,
        });
    }
  }
  assert.deepEqual(errors, []);
  console.log(
    `Responsive : ${routes.length} pages × 5 largeurs, navbar distincte, recherche compacte, actions séparées, dialogue mobile et aucun débordement : OK.`,
  );
} finally {
  await browser?.close();
  await app.close();
}
