import test from "node:test";
import assert from "node:assert/strict";
import { signatureImage } from "../server/signature-image.mjs";
test("une signature accepte un PNG borné et refuse HTML, SVG et image malformée", () => {
  const png =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==";
  assert.equal(signatureImage(png), png);
  assert.equal(signatureImage(null), null);
  for (const bad of [
    "data:image/svg+xml;base64,AAAA",
    "data:image/png;base64,AAAA",
    "<script>",
    "x".repeat(400001),
  ])
    assert.throws(() => signatureImage(bad));
});
