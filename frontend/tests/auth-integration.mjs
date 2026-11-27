import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { createProductionServer } from "../server/production.mjs";
import { createAuthService } from "../server/auth.mjs";
import { supplyConfiguration } from "../server/supply-postgres.mjs";
import { hashPassword } from "../server/auth-security.mjs";

const config = supplyConfiguration(),
  pool = new pg.Pool(config),
  prefix = `auth-${randomUUID()}`;
const adminId = randomUUID(),
  adminEmail = `${prefix}@example.org`,
  password = "Verification mot de passe 2026";
const sent = [],
  sheet = [
    ["Nom", "Email", "Rôle", "Matricule AM"],
    ["AM importé", `${prefix}-am@example.org`, "am", "AM-TEST"],
  ];
const environment = {
  NODE_ENV: "development",
  GOOGLE_CLIENT_ID: "test-google-client",
  PUBLIC_ORIGIN: "",
  SMTP_FROM: "test@example.org",
};
let suppliedPayload;
const auth = createAuthService({
  config,
  environment,
  verifyGoogle: async () => suppliedPayload,
  loadSheet: async () => sheet,
  sendMail: async (message) => sent.push(message),
});
let recorded, workspaceRead;
const database = {
  areaManagerWorkspace: async (managerId, options) => {
    workspaceRead = { managerId, options };
    return {
      areaManagers: [{ id: "AM-TEST", name: "AM Test" }],
    };
  },
  supplyWorkspace: async () => ({
    catalogue: {},
    requests: [],
    reservations: [],
  }),
  supplyAction: async (body, role, managerId) => {
    recorded = { body, role, managerId };
    return { ok: true };
  },
  snapshot: async () => ({ ok: true }),
  exportSales: async () => ({ total: 0, rows: [] }),
  administration: async () => ({ ok: true }),
  health: async () => {},
  close: async () => {},
};
const app = createProductionServer({ database, auth });
await pool.query(
  "INSERT INTO identity.app_user(id,name,email,role,password_hash) VALUES($1,'Admin test',$2,'admin',$3)",
  [adminId, adminEmail, await hashPassword(password)],
);
let base;
const request = async (
  path,
  { method = "GET", body, cookie, csrf, origin } = {},
) => {
  const r = await fetch(base + path, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...(csrf ? { "X-CSRF-Token": csrf } : {}),
      ...(method === "POST" ? { Origin: origin || base } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return {
    status: r.status,
    data: await r.json(),
    cookie: r.headers
      .getSetCookie()
      .find((c) => c.startsWith("ustock_session="))
      ?.split(";")[0],
    allCookies: r.headers.getSetCookie(),
  };
};
try {
  await new Promise((done) => app.server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${app.server.address().port}`;
  assert.equal((await request("/api/local-stock")).status, 401);
  assert.equal((await request("/api/analysis-selection")).status, 401);
  assert.equal(
    (
      await request("/api/auth/login", {
        method: "POST",
        body: { email: adminEmail, password: "incorrect" },
      })
    ).status,
    401,
  );
  const login = await request("/api/auth/login", {
    method: "POST",
    body: { email: adminEmail, password },
  });
  assert.equal(login.status, 200);
  assert.ok(
    login.allCookies.some(
      (c) => c.includes("HttpOnly") && c.includes("SameSite=Lax"),
    ),
  );
  const opts = { cookie: login.cookie, csrf: login.data.csrf };
  for (const stockRole of ["supply", "commercial"]) {
    await pool.query(
      "INSERT INTO identity.app_user(id,name,email,role,password_hash) SELECT $1,'Stock test',$2,$4,password_hash FROM identity.app_user WHERE id=$3",
      [randomUUID(), `${prefix}-${stockRole}@example.org`, adminId, stockRole],
    );
    const supply = await request("/api/auth/login", {
      method: "POST",
      body: { email: `${prefix}-${stockRole}@example.org`, password },
    });
    assert.equal(supply.status, 200);
    const supplyAccess = { cookie: supply.cookie };
    if (stockRole === "supply") {
      const signature =
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==";
      assert.equal(
        (
          await request("/api/signature", {
            ...supplyAccess,
            method: "POST",
            body: { image: signature },
          })
        ).status,
        403,
      );
      const saved = await request("/api/signature", {
        ...supplyAccess,
        csrf: supply.data.csrf,
        method: "POST",
        body: { image: signature, userId: adminId },
      });
      assert.equal(saved.status, 200);
      assert.equal(saved.data.image, signature);
      assert.equal(
        (await request("/api/signature", supplyAccess)).data.image,
        signature,
      );
      assert.equal((await request("/api/signature", opts)).data.image, null);
      // Le même compte de présentation conserve deux signatures indépendantes.
      assert.equal((await request('/api/signature?profile=supply',opts)).data.image,null);
      assert.equal((await request('/api/signature?profile=am',{...opts,method:'POST',body:{image:signature}})).status,200);
      assert.equal((await request('/api/signature?profile=am',opts)).data.image,signature);
      assert.equal((await request('/api/signature?profile=supply',opts)).data.image,null);
      await request('/api/signature?profile=supply',{...opts,method:'POST',body:{image:signature}});
      await request('/api/signature?profile=am',{...opts,method:'POST',body:{image:null}});
      assert.equal((await request('/api/signature?profile=am',opts)).data.image,null);
      assert.equal((await request('/api/signature?profile=supply',opts)).data.image,signature);
      assert.equal((await request('/api/signature?profile=am',supplyAccess)).status,403);
      await request('/api/signature?profile=supply',{...opts,method:'POST',body:{image:null}});
      assert.equal(
        (
          await request("/api/signature", {
            ...supplyAccess,
            csrf: supply.data.csrf,
            method: "POST",
            body: { image: "data:image/svg+xml;base64,AAAA" },
          })
        ).status,
        400,
      );
    } else
      assert.equal((await request("/api/signature", supplyAccess)).status, 403);
    assert.equal(
      (
        await request(
          "/api/local-stock?role=dg&view=stock&level=zone",
          supplyAccess,
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await request(
          "/api/sales-export?view=stock&exportDetails=true&status=INSTOCK",
          supplyAccess,
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await request(
          "/api/sales-export?view=stock&startDate=2026-10-01&endDate=2026-10-31",
          supplyAccess,
        )
      ).status,
      200,
    );
    for (const path of [
      "/api/local-stock?view=overview",
      "/api/local-stock?view=analytics",
      "/api/local-stock?view=stock&adminExport=true",
      "/api/sales-export",
      "/api/sales-export?view=stock&adminExport=true",
      "/api/analysis-selection",
      "/api/users",
    ])
      assert.equal((await request(path, supplyAccess)).status, 403, path);
  }
  const listing = await request("/api/users", opts);
  assert.equal(listing.status, 200);
  assert.ok(!JSON.stringify(listing.data).includes("password_hash"));
  assert.ok(!JSON.stringify(listing.data).includes("scrypt$"));
  assert.equal(
    (
      await request("/api/users", {
        ...opts,
        csrf: undefined,
        method: "POST",
        body: { action: "create" },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await request("/api/users", {
        ...opts,
        origin: "https://evil.example",
        method: "POST",
        body: { action: "create" },
      })
    ).status,
    403,
  );
  const sheetBody = {
    spreadsheet: "abcdefghijklmnopqrstuvwx",
    sheet: "Utilisateurs",
  };
  const preview = await request("/api/users", {
    ...opts,
    method: "POST",
    body: { action: "import-preview", ...sheetBody },
  });
  assert.equal(preview.status, 200);
  assert.equal(preview.data.rows[0].status, "NEW");
  const imported = await request("/api/users", {
    ...opts,
    method: "POST",
    body: {
      action: "import-execute",
      ...sheetBody,
      fingerprint: preview.data.fingerprint,
    },
  });
  assert.equal(imported.status, 200);
  assert.equal(imported.data.results[0].status, "SENT");
  assert.equal(sent.length, 1);
  const temp = sent[0].text.match(/Mot de passe temporaire : (.+)/)[1],
    amEmail = `${prefix}-am@example.org`;
  assert.ok(sent[0].text.includes(amEmail));
  let am = await request("/api/auth/login", {
    method: "POST",
    body: { email: amEmail, password: temp },
  });
  assert.equal(am.status, 200);
  assert.equal(am.data.user.mustChangePassword, true);
  assert.equal(
    (await request("/api/supply-requests?role=am", { cookie: am.cookie }))
      .status,
    428,
  );
  const changed = await request("/api/auth/password", {
    cookie: am.cookie,
    csrf: am.data.csrf,
    method: "POST",
    body: { password },
  });
  assert.equal(changed.status, 200);
  assert.equal(
    (await request("/api/auth/session", { cookie: am.cookie })).data.user,
    null,
  );
  am = await request("/api/auth/login", {
    method: "POST",
    body: { email: amEmail, password },
  });
  assert.equal(
    (await request("/api/users", { cookie: am.cookie })).status,
    403,
  );
  assert.equal(
    (await request("/api/local-stock", { cookie: am.cookie })).status,
    403,
  );
  assert.equal(
    (
      await request("/api/local-stock?view=stock&amId=AM-TEST", {
        cookie: am.cookie,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await request("/api/local-stock?view=stock&amId=OTHER", {
        cookie: am.cookie,
      })
    ).status,
    403,
  );
  assert.equal(
    (await request("/api/signature", { cookie: am.cookie })).data.image,
    null,
  );
  assert.equal(
    (
      await request("/api/supply-requests?role=am&managerId=OTHER", {
        cookie: am.cookie,
      })
    ).status,
    403,
  );
  assert.equal(
    (await request("/api/supply-requests?role=supply", { cookie: am.cookie }))
      .status,
    403,
  );
  let posted = await request("/api/supply-requests?role=am", {
    cookie: am.cookie,
    csrf: am.data.csrf,
    method: "POST",
    body: { action: "create", actor: "Usurpé", managerId: "OTHER" },
  });
  assert.equal(posted.status, 403);
  posted = await request("/api/supply-requests?role=am", {
    cookie: am.cookie,
    csrf: am.data.csrf,
    method: "POST",
    body: { action: "create", actor: "Usurpé" },
  });
  assert.equal(posted.status, 200);
  assert.equal(recorded.body.actor, "AM importé");
  const ownFiltered = await request(
    "/api/supply-requests?role=am&amId=OTHER&product=P1&startDate=2026-10-01",
    { cookie: am.cookie },
  );
  assert.equal(ownFiltered.status, 200);
  assert.equal(workspaceRead.managerId, "AM-TEST");
  assert.equal(workspaceRead.options.filters.product, "P1");
  assert.equal(workspaceRead.options.filters.startDate, "2026-10-01");
  assert.equal(workspaceRead.options.filters.amId, undefined);
  assert.equal(recorded.managerId, "AM-TEST");
  assert.equal(recorded.body.managerId, "AM-TEST");
  const user = (await request("/api/users", opts)).data.users.find(
    (u) => u.email === amEmail,
  );
  const reset = await request("/api/users", {
    ...opts,
    method: "POST",
    body: { action: "reset-password", id: user.id, version: user.version },
  });
  assert.equal(reset.status, 200);
  assert.ok(reset.data.temporaryPassword);
  assert.equal(
    (await request("/api/auth/session", { cookie: am.cookie })).data.user,
    null,
  );
  assert.equal(
    (
      await request("/api/auth/login", {
        method: "POST",
        body: { email: amEmail, password },
      })
    ).status,
    401,
  );
  let current = (await request("/api/users", opts)).data.users.find(
    (u) => u.email === amEmail,
  );
  const updated = await request("/api/users", {
    ...opts,
    method: "POST",
    body: { action: "update", ...current, active: false },
  });
  assert.equal(updated.status, 200);
  assert.equal(
    (
      await request("/api/auth/login", {
        method: "POST",
        body: { email: amEmail, password: reset.data.temporaryPassword },
      })
    ).status,
    401,
  );
  const challenge = await request("/api/auth/config");
  const nonceCookie = challenge.allCookies
    .find((c) => c.startsWith("ustock_google="))
    .split(";")[0];
  suppliedPayload = {
    sub: "test-sub",
    email: adminEmail,
    email_verified: true,
    hd: "example.org",
    nonce: challenge.data.nonce,
  };
  const googleLogin = await request("/api/auth/google", {
    method: "POST",
    cookie: nonceCookie,
    body: { credential: "verified-injected-token" },
  });
  assert.equal(googleLogin.status, 200);
  assert.equal(
    (
      await request("/api/auth/google", {
        method: "POST",
        cookie: nonceCookie,
        body: { credential: "verified-injected-token" },
      })
    ).status,
    401,
  );
  await request("/api/auth/logout", { ...opts, method: "POST", body: {} });
  assert.equal(
    (await request("/api/auth/session", { cookie: login.cookie })).data.user,
    null,
  );
  console.log(
    "Authentification réelle PostgreSQL : sessions, CSRF, rôles, import Sheets + SMTP simulés, changement et reset de mot de passe, désactivation, Google nonce et réseau AM imposé : OK.",
  );
} finally {
  await app.close();
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const ids = (
      await c.query(
        "SELECT id FROM identity.app_user WHERE email=ANY($1::text[])",
        [
          [
            adminEmail,
            `${prefix}-am@example.org`,
            `${prefix}-supply@example.org`,
            `${prefix}-commercial@example.org`,
          ],
        ],
      )
    ).rows.map((r) => r.id);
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
