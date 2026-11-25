import test from "node:test";
import assert from "node:assert/strict";
import { localPresentation } from "../server/presentation-access.mjs";
test("la présentation sans connexion exige une activation explicite et reste strictement locale", () => {
  const req = {
    socket: { remoteAddress: "127.0.0.1" },
    headers: { host: "localhost:5173" },
  };
  const env = { UKIT_AUTH_DISABLED: "true", NODE_ENV: "development" };
  assert.equal(localPresentation(req, env), true);
  assert.equal(
    localPresentation(req, { ...env, NODE_ENV: "production" }),
    false,
  );
  assert.equal(localPresentation(req, {}), false);
  assert.equal(
    localPresentation(
      { ...req, socket: { remoteAddress: "82.165.222.49" } },
      env,
    ),
    false,
  );
  for (const header of [
    "forwarded",
    "x-forwarded-for",
    "x-forwarded-host",
    "x-forwarded-proto",
  ])
    assert.equal(
      localPresentation(
        { ...req, headers: { ...req.headers, [header]: "proxy" } },
        env,
      ),
      false,
    );
  assert.equal(
    localPresentation({ ...req, headers: { host: "ustock.upowa.org" } }, env),
    false,
  );
  assert.equal(
    localPresentation(
      { ...req, headers: { host: "localhost.evil.example:5173" } },
      env,
    ),
    false,
  );
});
