import test from "node:test";
import assert from "node:assert/strict";
import {
  hashPassword,
  verifyPassword,
  gmail,
} from "../server/auth-security.mjs";
import { parseUsersSheet } from "../server/user-import.mjs";
test("les mots de passe sont salés et vérifiés sans comparaison en clair", async () => {
  const a = await hashPassword("Un mot de passe de test 2026"),
    b = await hashPassword("Un mot de passe de test 2026");
  assert.notEqual(a, b);
  assert.ok(!a.includes("passe"));
  assert.equal(await verifyPassword("Un mot de passe de test 2026", a), true);
  assert.equal(await verifyPassword("incorrect", a), false);
  assert.equal(await verifyPassword("anything", "broken"), false);
  await assert.rejects(() => hashPassword("court"), /12/);
  assert.equal(gmail(" ITADMIN@UPOWA.ORG "), "itadmin@upowa.org");
  assert.throws(() => gmail("bad\r\n@example.org"));
});
test("import Sheets : rôles, doublons, comptes existants et réseau AM sont contrôlés", () => {
  const values = [
    ["Nom", "Email", "Rôle", "Matricule AM"],
    ["Directeur", "dg@example.org", "directeur"],
    ["AM", "am@example.org", "area manager", "AM1"],
    ["Repeat", "am@example.org", "commercial"],
    ["Unknown AM", "other@example.org", "am", "UNKNOWN"],
    ["Exists", "existing@example.org", "admin"],
  ];
  const rows = parseUsersSheet(
    values,
    [{ email: "existing@example.org", role: "admin", active: true }],
    [{ id: "AM1" }],
  );
  assert.deepEqual(
    rows.map((r) => r.status),
    ["NEW", "NEW", "INVALID", "INVALID", "EXISTS"],
  );
  assert.equal(rows[0].role, "director");
  assert.equal(rows[1].managerId, "AM1");
  assert.throws(() => parseUsersSheet([["Nom"], ["Test"]], [], []), /Colonnes/);
});
