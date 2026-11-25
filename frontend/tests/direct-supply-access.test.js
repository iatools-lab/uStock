import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { registerDirectSupplyRoutes } from "../server/direct-supply-routes.mjs";
test("seul le destinataire connecté reçoit ses expéditions, sans usurpation du nom ou du profil", async () => {
  let handler, recorded;
  registerDirectSupplyRoutes(
    {
      middlewares: {
        use: (path, fn) => {
          handler = fn;
        },
      },
    },
    {
      directWorkspace: async (options) => {
        recorded = options;
        return { shipments: [] };
      },
      directAction: async (body, options) => {
        recorded = { body, ...options };
        return { ok: true };
      },
    },
  );
  async function run(user, url, body) {
    const req = Readable.from(body ? [JSON.stringify(body)] : []);
    req.url = url;
    req.method = body ? "POST" : "GET";
    req.headers = { "content-type": "application/json" };
    req.auth = user ? { user } : null;
    let output;
    const res = {
      statusCode: 200,
      setHeader() {},
      end(value) {
        output = JSON.parse(value);
      },
    };
    await handler(req, res);
    return { status: res.statusCode, data: output };
  }
  const dile = { role: "dile", managerId: "DILE1", name: "DILE connecté" };
  assert.equal((await run(null, "?view=receiver")).status, 401);
  assert.equal((await run(dile, "?view=sender")).status, 403);
  assert.equal(
    (await run(dile, "?view=receiver&type=am&recipientId=OTHER")).status,
    200,
  );
  assert.deepEqual(recorded.scope, { type: "dile", id: "DILE1" });
  assert.equal(
    (await run(dile, "?view=receiver", { action: "send" })).status,
    403,
  );
  assert.equal(
    (
      await run(dile, "?view=receiver&recipientId=OTHER", {
        action: "receive",
        actor: "Faux nom",
        id: "id",
      })
    ).status,
    200,
  );
  assert.equal(recorded.body.actor, "DILE connecté");
  assert.deepEqual(recorded.scope, { type: "dile", id: "DILE1" });
  assert.equal(
    (await run({ role: "commercial" }, "?view=receiver")).status,
    403,
  );
  assert.equal(
    (await run({ role: "supply", name: "Supply" }, "?view=sender")).status,
    200,
  );
});
