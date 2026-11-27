import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  createDeliveryNote,
  deliveryShipment,
  hasDeliverySignature,
} from "../src/domain/delivery-note.js";
const signature=`data:image/png;base64,${(await readFile(new URL('../public/images/upowa-logo.png',import.meta.url))).toString('base64')}`;

test('aucun bon ne peut être généré sans une signature apposée et une image invalide bloque le PDF',async()=>{
 const shipment={id:'unsigned',sentAt:'2026-11-25',lines:[{productId:'P',productName:'Kit',sent:1}]};
 assert.equal(hasDeliverySignature(shipment),false);
 await assert.rejects(createDeliveryNote(shipment),/signature/i);
 await assert.rejects(createDeliveryNote({...shipment,senderSignature:'texte'}),/signature/i);
 await assert.rejects(createDeliveryNote({...shipment,senderSignature:'data:image/png;base64,YWJj'}));
 assert.equal(hasDeliverySignature({...shipment,receiverSignature:signature}),true);
});

test("le bon conserve expédition, destinataire, quantités et écarts sans inventer une réception", async () => {
  const shipment = {
    id: "test-bon",
    sentAt: "2026-11-25T10:00:00Z",
    recipientName: "AM Test",
    recipientId: "AM1",
    warehouseName: "Central",
    sender: "Supply",
    senderSignature: signature,
    lines: [
      { productId: "P1", productName: "Kit complet", sent: 12, received: null },
    ],
  };
  const draft = await createDeliveryNote(shipment);
  const content = draft.output();
  assert.ok(content.startsWith("%PDF"));
  // Utilise le contenu texte des pages avant compression PDF.
  const documentText = draft.internal.pages.flat().join(" ");
  assert.ok(documentText.includes("AM Test"));
  assert.ok(!documentText.includes("Entrep"));
  assert.ok(documentText.includes("8181"));
  assert.ok(documentText.includes("contact@upowa.org"));
  assert.ok(documentText.includes("Total envoy"));
  assert.ok(!documentText.includes("R\u00e9ception enregistr"));
  const received = await createDeliveryNote({
    ...shipment,
    receivedAt: "2026-11-25T14:00:00Z",
    receivedBy: "AM Test",
    receiptNote: "2 manquants",
    lines: [{ ...shipment.lines[0], received: 10 }],
  });
  assert.ok(received.internal.pages.flat().join(" ").includes("2 manquants"));
  assert.equal(deliveryShipment({ shipment: null }), null);
});

test("un bon long reste paginé et les quantités historiques proviennent des kits expédiés", async () => {
  const legacy = deliveryShipment({
    id: "legacy",
    managerName: "AM",
    managerId: "1",
    shipment: { shippedAt: "2026-11-25T10:00:00Z",senderSignature:signature },
    lines: [
      {
        productId: "P1",
        productName: "Kit",
        approved: 20,
        shipped: 9,
        received: 0,
      },
    ],
  });
  assert.equal(legacy.lines[0].sent, 9);
  assert.equal(legacy.lines[0].received, null);
  const doc = await createDeliveryNote({
    ...legacy,
    lines: Array.from({ length: 100 }, (_, i) => ({
      productId: `P${i}`,
      productName: "Kit complet avec nom très long pour le bon",
      sent: i + 1,
    })),
  });
  assert.ok(doc.getNumberOfPages() > 1);
});

test("le logo et les deux signatures sont incorporés au PDF", async () => {
  const logo = new Uint8Array(
    await readFile(new URL("../public/images/upowa-logo.png", import.meta.url)),
  );
  const image = `data:image/png;base64,${Buffer.from(logo).toString("base64")}`;
  const doc = await createDeliveryNote(
    {
      id: "signed-example",
      sentAt: "2026-11-25T10:00:00Z",
      warehouseName: "Expéditeur central",
      recipientName: "AM test",
      sender: "Supply",
      receivedBy: "AM test",
      receivedAt: "2026-11-25T14:00:00Z",
      senderSignature: image,
      receiverSignature: image,
      lines: [{ productId: "P", productName: "Kit", sent: 2, received: 2 }],
    },
    { logo },
  );
  assert.ok(
    (
      doc.internal.pages
        .flat()
        .join(" ")
        .match(/\/I\d+ Do/g) || []
    ).length >= 3,
  );
});
