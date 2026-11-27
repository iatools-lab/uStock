const text = (value) =>
  String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/[’‘]/g, "'")
    .replace(/[–—]/g, "-");
const date = (value) =>
  value && Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleString("fr-FR", { timeZone: "Africa/Douala" })
    : "Non renseignée";

export function deliveryShipment(request) {
  if (!request.shipment?.shippedAt) return null;
  return {
    id: request.id,
    requestId: request.id,
    sentAt: request.shipment.shippedAt,
    recipientName: request.managerName,
    recipientId: request.managerId,
    warehouseName: request.warehouseName,
    sender: request.reviewer,
    senderSignature: request.shipment.senderSignature,
    receiverSignature: request.shipment.receiverSignature,
    receivedAt: request.shipment.receivedAt,
    receivedBy: request.shipment.receivedBy,
    receiptNote: request.shipment.receiptNote,
    carrier: request.shipment.carrier,
    tracking: request.shipment.tracking,
    lines: request.lines
      .filter((l) => l.shipped > 0)
      .map((l) => ({
        ...l,
        sent: l.shipped,
        received: request.shipment.receivedAt ? l.received : null,
      })),
  };
}

export function hasDeliverySignature(shipment) {
  return [shipment?.senderSignature,shipment?.receiverSignature].some(image=>typeof image==='string'&&/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(image));
}

export async function createDeliveryNote(shipment, { logo } = {}) {
  if (!shipment?.sentAt || !shipment.lines?.length)
    throw new Error("Le bon sera disponible après l’expédition.");
  if (!hasDeliverySignature(shipment))
    throw new Error("Une signature doit être apposée sur cette livraison avant de télécharger le bon.");
  const { jsPDF } = await import("jspdf");
  if (!logo && typeof window !== "undefined") {
    const response = await fetch("/images/upowa-logo.png");
    if (!response.ok) throw new Error("Logo indisponible.");
    logo = new Uint8Array(await response.arrayBuffer());
  }
  const doc = new jsPDF({ compress: true }),
    navy = [0, 26, 112],
    orange = [255, 97, 20];
  const confirmed = Boolean(shipment.receivedAt);
  doc.setProperties({ title: "Bon de livraison", subject: text(shipment.id) });
  const write = (value, x, y, size = 10, bold = false, color = navy) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(...color);
    doc.text(text(value), x, y);
  };
  function header() {
    if (logo) doc.addImage(logo, "PNG", 16, 12, 47, 18);
    else write("upOwa", 16, 26, 26, true);
    write("8181  |  242 23 20 20", 127, 18, 10, true);
    write("contact@upowa.org", 127, 25, 9);
    write("Bastos, Yaoundé - Cameroun", 127, 31, 8);
    doc.setFillColor(...navy);
    doc.roundedRect(16, 40, 178, 18, 3, 3, "F");
    write("BON DE LIVRAISON", 22, 51, 16, true, [255, 255, 255]);
    write(date(shipment.sentAt), 141, 51, 8, false, [255, 255, 255]);
    doc.setDrawColor(...orange);
    doc.setLineWidth(1);
    doc.line(16, 61, 194, 61);
  }
  let y = 70;
  function next() {
    doc.addPage();
    header();
    y = 70;
  }
  function paragraph(value, bold = false) {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(9);
    for (const line of doc.splitTextToSize(text(value), 174)) {
      if (y > 258) next();
      write(line, 18, y, 9, bold);
      y += 5;
    }
  }
  header();
  paragraph(`Référence : BL-${shipment.id}`, true);
  if (shipment.requestId) paragraph(`Demande : ${shipment.requestId}`);
  else paragraph("Approvisionnement sans demande préalable");
  y += 4;
  paragraph(
    `EXPÉDITEUR : ${shipment.warehouseName || shipment.sender || "Non renseigné"}`,
    true,
  );
  if (shipment.sender) paragraph(`Responsable de l’envoi : ${shipment.sender}`);
  y += 3;
  paragraph(
    `DESTINATAIRE : ${shipment.recipientName || "Non renseigné"}`,
    true,
  );
  if (shipment.recipientId) paragraph(`Matricule : ${shipment.recipientId}`);
  if (shipment.carrier) paragraph(`Transporteur : ${shipment.carrier}`);
  if (shipment.tracking) paragraph(`Suivi : ${shipment.tracking}`);
  y += 7;
  function tableHead() {
    doc.setFillColor(...navy);
    doc.rect(16, y - 5, 178, 10, "F");
    for (const [label, x] of [
      ["Kit / référence", 20],
      ["Envoyé", 124],
      ["Reçu", 149],
      ["Écart", 173],
    ])
      write(label, x, y + 1, 9, true, [255, 255, 255]);
    y += 12;
  }
  tableHead();
  let total = 0,
    received = 0;
  for (const [index, line] of shipment.lines.entries()) {
    doc.setFontSize(9);
    const labels = doc.splitTextToSize(text(line.productName), 95),
      refs = doc.splitTextToSize(text(line.productId), 95);
    const height = Math.max(15, (labels.length + refs.length) * 4.5 + 5);
    if (y + height > 251) {
      next();
      tableHead();
    }
    if (index % 2 === 0) {
      doc.setFillColor(244, 247, 252);
      doc.rect(16, y - 4, 178, height, "F");
    }
    labels.forEach((v, i) => write(v, 20, y + i * 4.5, 9, true));
    refs.forEach((v, i) =>
      write(v, 20, y + (labels.length + i) * 4.5, 7, false, [102, 116, 139]),
    );
    write(line.sent, 127, y, 10, true);
    write(confirmed && line.received != null ? line.received : "-", 151, y, 10);
    const delta =
      confirmed && line.received != null
        ? Number(line.received) - Number(line.sent)
        : null;
    write(
      delta == null ? "-" : delta > 0 ? `+${delta}` : delta,
      176,
      y,
      10,
      Boolean(delta),
      delta ? orange : navy,
    );
    total += Number(line.sent);
    received += Number(line.received || 0);
    y += height;
  }
  y += 4;
  paragraph(
    `Total envoyé : ${total} kits${confirmed ? `  |  Total reçu : ${received}` : ""}`,
    true,
  );
  paragraph(
    confirmed
      ? `Réception enregistrée le ${date(shipment.receivedAt)} par ${shipment.receivedBy || shipment.recipientName}`
      : "Réception à confirmer. Les quantités reçues seront renseignées après comptage.",
  );
  if (shipment.receiptNote)
    paragraph(`Écarts / observations : ${shipment.receiptNote}`);
  if (y + 58 > 260) next();
  y += 8;
  for (const [x, title, name, image] of [
    [16, "Expéditeur", shipment.sender, shipment.senderSignature],
    [
      108,
      "Réceptionnaire",
      shipment.receivedBy,
      confirmed ? shipment.receiverSignature : null,
    ],
  ]) {
    doc.setDrawColor(220, 227, 238);
    doc.roundedRect(x, y, 86, 48, 2, 2);
    write(title, x + 5, y + 8, 10, true);
    doc.setFontSize(8);
    const signatureName = doc.splitTextToSize(text(name || "À confirmer"), 75).slice(0, 2);
    signatureName.forEach((line,index)=>write(line,x+5,y+14+index*4,8));
    if (image) {
      const props = doc.getImageProperties(image),
        ratio = Math.min(72 / props.width, 19 / props.height);
      doc.addImage(
        image,
        "PNG",
        x + 7 + (72 - props.width * ratio) / 2,
        y + 22,
        props.width * ratio,
        props.height * ratio,
      );
    } else
      write("Signature non apposée", x + 5, y + 31, 8, false, [116, 128, 148]);
  }
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...orange);
    doc.setLineWidth(0.5);
    doc.line(16, 274, 194, 274);
    write(
      "À côté du restaurant Tobassi, Quartier Bastos, Yaoundé, Cameroun",
      16,
      280,
      8,
    );
    write(
      "Localisation : 3.897205, 11.504831  |  contact@upowa.org",
      16,
      285,
      8,
    );
    write(`Page ${i} / ${pages}`, 173, 290, 7);
  }
  return doc;
}
