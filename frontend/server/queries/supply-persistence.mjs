import { randomUUID } from "node:crypto";
import { directRepository } from "./direct-supply.mjs";
import { salesObjectiveRepository } from "./sales-objectives.mjs";
import {
  SupplyError,
  text,
  note,
  count,
  proposalFields,
} from "../supply-store.mjs";

const fail = (message, status = 400) => {
  throw new SupplyError(message, status);
};
const iso = (v) => (v instanceof Date ? v.toISOString() : v);
export function supplyRepository(client) {
  const query = async (sql, values = []) =>
    (await client.query(sql, values)).rows;
  const log = (id, action, actor, message, at) =>
    query(
      "INSERT INTO supply.supply_history(request_id,action,actor,note,created_at) VALUES($1,$2,$3,$4,$5)",
      [id, action, actor, message, at],
    );
  async function readRequests(ids = null) {
    const requests = await query(
      "SELECT *,needed_on::text AS date_text FROM supply.supply_request" +
        (ids ? " WHERE id=ANY($1::uuid[])" : "") +
        " ORDER BY created_at DESC,id DESC",
      ids ? [ids] : [],
    );
    if (!requests.length) return [];
    const requestIds = requests.map((r) => r.id);
    const group = (rows) => {
      const groups = new Map();
      for (const { request_id, ...r } of rows) {
        if (!groups.has(request_id)) groups.set(request_id, []);
        groups.get(request_id).push(r);
      }
      return groups;
    };
    const shipments = group(
      await query(
        "SELECT * FROM supply.supply_shipment WHERE request_id=ANY($1::uuid[])",
        [requestIds],
      ),
    );
    const lines = group(
      await query(
        'SELECT request_id,product_id AS "productId",product_name AS "productName",requested,approved,manager_proposed AS "managerProposed" FROM supply.supply_line WHERE request_id=ANY($1::uuid[]) ORDER BY product_name',
        [requestIds],
      ),
    );
    const kits = group(
      await query(
        'SELECT request_id,serial_number AS "serialNumber",product_id AS "productId",source_confirmed AS "sourceConfirmed",received,condition FROM supply.supply_shipment_kit WHERE request_id=ANY($1::uuid[]) AND active ORDER BY product_id,serial_number',
        [requestIds],
      ),
    );
    const extras = group(
      await query(
        "SELECT request_id,serial_number FROM supply.supply_receipt_extra WHERE request_id=ANY($1::uuid[]) ORDER BY serial_number",
        [requestIds],
      ),
    );
    const history = group(
      await query(
        'SELECT request_id,action,actor,note,created_at AS "createdAt" FROM supply.supply_history WHERE request_id=ANY($1::uuid[]) ORDER BY id',
        [requestIds],
      ),
    );
    const direct = new Map(
      (await directRepository(client).directList(null, requestIds)).map((s) => [
        s.requestId,
        s,
      ]),
    );
    return requests.map((r) => {
      const linked = direct.get(r.id);
      const s = shipments.get(r.id)?.[0];
      const shipment = s
        ? {
            preparedAt: iso(s.prepared_at),
            shippedAt: iso(s.shipped_at),
            carrier: s.carrier,
            tracking: s.tracking,
            receivedAt: iso(s.received_at),
            receivedBy: s.received_by,
            receiptNote: s.receipt_note,
            resolutionNote: s.resolution_note,
            extraSerialNumbers: (extras.get(r.id) || []).map(
              (k) => k.serial_number,
            ),
            kits: kits.get(r.id) || [],
            senderSignature: s.sender_signature,
            receiverSignature: s.receiver_signature,
          }
        : null;
      return {
        id: r.id,
        managerId: r.manager_id,
        managerName: r.manager_name,
        author: r.author,
        neededOn: r.date_text,
        note: r.note,
        status: r.status,
        version: r.version,
        createdAt: iso(r.created_at),
        updatedAt: iso(r.updated_at),
        warehouseId: r.warehouse_id,
        warehouseName: r.warehouse_name,
        reviewer: r.reviewer,
        reviewNote: r.review_note,
        commercialActor: r.commercial_actor,
        transmittedAt: iso(r.transmitted_at),
        origin: r.origin,
        directShipmentId: linked?.id || null,
        shipment,
        lines: (lines.get(r.id) || []).map((l) => {
          const productKits =
            shipment?.kits.filter((k) => k.productId === l.productId) || [];
          return {
            ...l,
            prepared:
              linked?.lines.find((p) => p.productId === l.productId)?.sent ??
              productKits.length,
            shipped:
              linked?.lines.find((p) => p.productId === l.productId)?.sent ??
              (shipment?.shippedAt ? productKits.length : 0),
            received: linked
              ? linked.lines.find((p) => p.productId === l.productId)
                  ?.received || 0
              : shipment?.receivedAt
                ? productKits.filter((k) => k.received).length
                : 0,
            damaged: productKits.filter((k) => k.condition === "DAMAGED")
              .length,
          };
        }),
        history: (history.get(r.id) || []).map((h) => ({
          ...h,
          createdAt: iso(h.createdAt),
        })),
      };
    });
  }
  async function get(id) {
    const [request] = await readRequests([id]);
    if (!request) fail("Demande introuvable.", 404);
    return request;
  }
  async function check(body, statuses) {
    const r = await get(text(body.id, "Demande"));
    if (r.version !== body.version)
      fail("Cette demande a changé. Actualisez.", 409);
    if (!statuses.includes(r.status))
      fail("Cette action ne correspond pas à l’état de la demande.", 409);
    return r;
  }
  async function change(
    r,
    status,
    actor,
    message,
    at = new Date().toISOString(),
  ) {
    await query(
      "UPDATE supply.supply_request SET status=$1,version=version+1,updated_at=$2 WHERE id=$3",
      [status, at, r.id],
    );
    await log(r.id, status, actor, message, at);
    return get(r.id);
  }
  const reservations = async () =>
    (
      await query(
        'SELECT warehouse_id AS "warehouseId",product_id AS "productId",sum(quantity)::int quantity FROM (SELECT warehouse_id,product_id,quantity FROM supply.reservations UNION ALL SELECT s.warehouse_id,k.product_id,count(*)::bigint FROM supply.direct_kit k JOIN supply.direct_shipment s ON s.id=k.shipment_id WHERE NOT k.source_confirmed GROUP BY 1,2) r GROUP BY warehouse_id,product_id',
      )
    ).map((r) => ({ ...r, quantity: Number(r.quantity) }));
  const allocatedSerials = () =>
    query(
      'SELECT serial_number AS "serialNumber",request_id AS "requestId" FROM supply.supply_shipment_kit WHERE active UNION ALL SELECT serial_number,shipment_id FROM supply.direct_kit',
    );
  return {
    ...directRepository(client),
    ...salesObjectiveRepository(client),
    get,
    reservations,
    allocatedSerials,
    list: () => readRequests(),
    async create(body, catalogue) {
      const key = text(body.requestKey, "Identifiant de saisie");
      const [existing] = await query(
        "SELECT id,manager_id FROM supply.supply_request WHERE request_key=$1",
        [key],
      );
      if (existing) {
        if (existing.manager_id !== body.managerId)
          fail("Identifiant de saisie déjà utilisé.", 409);
        return get(existing.id);
      }
      const manager = catalogue.areaManagers.find(
        (m) => m.id === body.managerId,
      );
      if (!manager) fail("Choisissez un Area manager du référentiel.");
      const actor = text(body.actor, "Nom"),
        { lines, message } = proposalFields(body, catalogue),
        id = randomUUID(),
        at = new Date().toISOString();
      await query(
        "INSERT INTO supply.supply_request(id,request_key,manager_id,manager_name,author,needed_on,note,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$8)",
        [id, key, manager.id, manager.name, actor, body.neededOn, message, at],
      );
      for (const l of lines)
        await query(
          "INSERT INTO supply.supply_line(request_id,product_id,product_name,requested,manager_proposed) VALUES($1,$2,$3,$4,$4)",
          [id, l.productId, l.productName, l.requested],
        );
      await log(id, "PROPOSED", actor, message, at);
      return get(id);
    },
    async update(body, catalogue) {
      const r = await check(body, ["PROPOSED"]);
      if (body.managerId !== r.managerId)
        fail("La demande doit rester dans le même réseau.", 403);
      const actor = text(body.actor, "Nom"),
        { lines, message } = proposalFields(body, catalogue);
      await query("DELETE FROM supply.supply_line WHERE request_id=$1", [r.id]);
      for (const l of lines)
        await query(
          "INSERT INTO supply.supply_line(request_id,product_id,product_name,requested,manager_proposed) VALUES($1,$2,$3,$4,$4)",
          [r.id, l.productId, l.productName, l.requested],
        );
      await query(
        "UPDATE supply.supply_request SET needed_on=$1,note=$2 WHERE id=$3",
        [body.neededOn, message, r.id],
      );
      const at = new Date().toISOString();
      await query(
        "UPDATE supply.supply_request SET version=version+1,updated_at=$1 WHERE id=$2",
        [at, r.id],
      );
      await log(
        r.id,
        "UPDATED",
        actor,
        `Avant : ${r.lines.map((l) => `${l.productName} : ${l.requested}`).join(", ")} ; après : ${lines.map((l) => `${l.productName} : ${l.requested}`).join(", ")}. Date souhaitée : ${r.neededOn} → ${body.neededOn}.`,
        at,
      );
      return get(r.id);
    },
    async transmit(body) {
      const r = await check(body, ["PROPOSED"]),
        actor = text(body.actor, "Nom du commercial"),
        message = note(body.note || "");
      if (body.action === "reject-proposal") {
        if (!message) fail("Indiquez le motif du refus.");
        await query(
          "UPDATE supply.supply_request SET commercial_actor=$1,reviewer=$1,review_note=$2 WHERE id=$3",
          [actor, message, r.id],
        );
        return change(r, "REJECTED", actor, message);
      }
      if (body.action !== "transmit") fail("Action inconnue.");
      if (!Array.isArray(body.lines) || body.lines.length !== r.lines.length)
        fail("Vérifiez toutes les quantités.");
      const quantities = new Map();
      for (const l of body.lines) {
        if (
          quantities.has(l.productId) ||
          !r.lines.some((p) => p.productId === l.productId)
        )
          fail("Produit invalide ou répété.");
        const q = count(l.quantity);
        if (!q) fail("Une quantité transmise doit être positive.");
        quantities.set(l.productId, q);
      }
      for (const l of r.lines)
        await query(
          "UPDATE supply.supply_line SET requested=$1 WHERE request_id=$2 AND product_id=$3",
          [quantities.get(l.productId), r.id, l.productId],
        );
      const at = new Date().toISOString();
      await query(
        "UPDATE supply.supply_request SET commercial_actor=$1,transmitted_at=$2 WHERE id=$3",
        [actor, at, r.id],
      );
      return change(r, "SUBMITTED", actor, message, at);
    },
    async review(body, catalogue) {
      const r = await check(body, ["SUBMITTED"]),
        actor = text(body.actor, "Nom du validateur"),
        message = note(body.note || "");
      if (body.action === "reject") {
        if (!message) fail("Indiquez le motif du refus.");
        await query(
          "UPDATE supply.supply_request SET reviewer=$1,review_note=$2 WHERE id=$3",
          [actor, message, r.id],
        );
        return change(r, "REJECTED", actor, message);
      }
      if (body.action !== "approve") fail("Action inconnue.");
      const warehouse = catalogue.warehouses.find(
        (w) => w.id === body.warehouseId,
      );
      if (!warehouse) fail("Choisissez un entrepôt source.");
      if (!Array.isArray(body.lines) || body.lines.length !== r.lines.length)
        fail("Toutes les lignes doivent être vérifiées.");
      const quantities = new Map();
      for (const l of body.lines) {
        if (
          quantities.has(l.productId) ||
          !r.lines.some((p) => p.productId === l.productId)
        )
          fail("Produit invalide ou répété.");
        quantities.set(l.productId, count(l.quantity));
      }
      const reserved = await reservations();
      let total = 0;
      for (const l of r.lines) {
        const q = quantities.get(l.productId);
        if (q === undefined) fail("Toutes les lignes doivent être vérifiées.");
        const stock =
          catalogue.stock.find(
            (s) =>
              s.warehouseId === warehouse.id && s.productId === l.productId,
          )?.quantity || 0;
        const held =
          reserved.find(
            (s) =>
              s.warehouseId === warehouse.id && s.productId === l.productId,
          )?.quantity || 0;
        if (q > Math.max(0, stock - held))
          fail(
            `Stock insuffisant pour ${l.productName}. Actualisez les quantités.`,
            409,
          );
        total += q;
      }
      if (!total) fail("Validez au moins un kit ou refusez la demande.");
      for (const l of r.lines)
        await query(
          "UPDATE supply.supply_line SET approved=$1 WHERE request_id=$2 AND product_id=$3",
          [quantities.get(l.productId), r.id, l.productId],
        );
      await query(
        "UPDATE supply.supply_request SET warehouse_id=$1,warehouse_name=$2,reviewer=$3,review_note=$4 WHERE id=$5",
        [warehouse.id, warehouse.name, actor, message, r.id],
      );
      return change(r, "APPROVED", actor, message);
    },
    async cancel(body, role) {
      const statuses =
        role === "am"
          ? ["PROPOSED"]
          : role === "commercial"
            ? ["PROPOSED", "SUBMITTED"]
            : role === "supply"
              ? ["APPROVED", "PREPARED"]
              : [];
      const r = await check(body, statuses),
        actor = text(body.actor, "Nom"),
        message = note(body.note || "");
      if (!message) fail("Indiquez le motif de l’annulation.");
      await query(
        "UPDATE supply.supply_shipment_kit SET active=false WHERE request_id=$1",
        [r.id],
      );
      return change(r, "CANCELLED", actor, message);
    },
    async prepare(body, candidates) {
      const r = await check(body, ["APPROVED"]),
        actor = text(body.actor, "Préparateur");
      if (
        !Array.isArray(body.serialNumbers) ||
        !body.serialNumbers.length ||
        body.serialNumbers.length > 10000
      )
        fail("Sélectionnez les identifiants des kits à préparer.");
      const serials = body.serialNumbers.map((s) => text(s, "Identifiant kit"));
      if (new Set(serials).size !== serials.length)
        fail("Un kit ne peut apparaître deux fois.");
      const selected = serials.map((s) => {
        const k = candidates.find(
          (k) => k.serialNumber === s && k.warehouseId === r.warehouseId,
        );
        if (!k)
          fail(
            "Un kit sélectionné n’est plus disponible dans cet entrepôt.",
            409,
          );
        return k;
      });
      const allocated = await allocatedSerials();
      if (
        selected.some((k) =>
          allocated.some((a) => a.serialNumber === k.serialNumber),
        )
      )
        fail("Un kit est déjà affecté à une autre demande.", 409);
      if (
        selected.some((k) => !r.lines.some((l) => l.productId === k.productId))
      )
        fail("Produit absent de la demande.");
      for (const l of r.lines)
        if (
          selected.filter((k) => k.productId === l.productId).length !==
          l.approved
        )
          fail(
            `Sélectionnez exactement ${l.approved} kit(s) pour ${l.productName}.`,
          );
      const at = new Date().toISOString();
      await query(
        "INSERT INTO supply.supply_shipment(request_id,prepared_at) VALUES($1,$2)",
        [r.id, at],
      );
      for (const k of selected)
        await query(
          "INSERT INTO supply.supply_shipment_kit(request_id,serial_number,product_id) VALUES($1,$2,$3)",
          [r.id, k.serialNumber, k.productId],
        );
      return change(
        r,
        "PREPARED",
        actor,
        `${selected.length} kits identifiés pour la préparation.`,
        at,
      );
    },
    async dispatch(body, candidates) {
      const r = await check(body, ["PREPARED"]),
        actor = text(body.actor, "Expéditeur"),
        carrier = text(body.carrier, "Transporteur"),
        tracking = text(body.tracking, "Référence d’expédition");
      if (!r.shipment?.kits.length)
        fail("Les identifiants des kits doivent être préparés.");
      for (const k of r.shipment.kits)
        if (
          !candidates.some(
            (c) =>
              c.serialNumber === k.serialNumber &&
              c.productId === k.productId &&
              c.warehouseId === r.warehouseId,
          )
        )
          fail(
            `Le kit ${k.serialNumber} n’est plus disponible à la source. Revoyez la préparation.`,
            409,
          );
      const at = new Date().toISOString();
      await query(
        "UPDATE supply.supply_shipment SET shipped_at=$1,carrier=$2,tracking=$3 WHERE request_id=$4",
        [at, carrier, tracking, r.id],
      );
      await query(
        "UPDATE supply.supply_shipment SET sender_signature=$1 WHERE request_id=$2",
        [body.signatureImage || null, r.id],
      );
      return change(r, "SHIPPED", actor, `${carrier} · ${tracking}`, at);
    },
    async receive(body) {
      const r = await check(body, ["SHIPPED"]),
        actor = text(body.actor, "Réceptionnaire");
      if (
        !Array.isArray(body.kits) ||
        body.kits.length !== r.shipment.kits.length
      )
        fail("Vérifiez tous les kits expédiés.");
      const seen = new Set();
      let discrepancy = false;
      for (const k of body.kits) {
        if (
          seen.has(k.serialNumber) ||
          !r.shipment.kits.some((p) => p.serialNumber === k.serialNumber)
        )
          fail("Identifiant de réception invalide.");
        seen.add(k.serialNumber);
        if (!["OK", "DAMAGED", "MISSING"].includes(k.condition))
          fail("État de réception invalide.");
        discrepancy ||= k.condition !== "OK";
      }
      const extras = body.extraSerialNumbers || [];
      if (!Array.isArray(extras) || extras.length > 1000)
        fail("Liste des kits supplémentaires invalide.");
      const extraIds = extras.map((s) => text(s, "Identifiant supplémentaire"));
      if (
        new Set(extraIds).size !== extraIds.length ||
        extraIds.some((s) => seen.has(s))
      )
        fail("Un identifiant de réception ne peut être compté deux fois.");
      discrepancy ||= extraIds.length > 0;
      const at = new Date().toISOString(),
        message = note(body.note || "");
      for (const s of extraIds)
        await query(
          "INSERT INTO supply.supply_receipt_extra(request_id,serial_number) VALUES($1,$2)",
          [r.id, s],
        );
      for (const k of body.kits)
        await query(
          "UPDATE supply.supply_shipment_kit SET received=$1,condition=$2 WHERE request_id=$3 AND serial_number=$4",
          [k.condition !== "MISSING", k.condition, r.id, k.serialNumber],
        );
      await query(
        "UPDATE supply.supply_shipment SET received_at=$1,received_by=$2,receipt_note=$3 WHERE request_id=$4",
        [at, actor, message, r.id],
      );
      await query(
        "UPDATE supply.supply_shipment SET receiver_signature=$1 WHERE request_id=$2",
        [body.signatureImage || null, r.id],
      );
      return change(
        r,
        discrepancy ? "DISPUTED" : "RECEIVED",
        actor,
        message,
        at,
      );
    },
    async resolve(body) {
      const r = await check(body, ["DISPUTED"]),
        actor = text(body.actor, "Responsable"),
        message = note(body.note || "");
      if (!message) fail("Indiquez comment l’écart a été résolu.");
      await query(
        "UPDATE supply.supply_shipment SET resolution_note=$1 WHERE request_id=$2",
        [message, r.id],
      );
      return change(r, "RESOLVED", actor, message);
    },
    async reconcileSource(candidates, requestIds = null) {
      const kits = await query(
        "SELECT k.request_id,k.serial_number,r.warehouse_id FROM supply.supply_shipment_kit k JOIN supply.supply_request r ON r.id=k.request_id WHERE k.active AND NOT k.source_confirmed AND r.status IN ('SHIPPED','RECEIVED','DISPUTED','RESOLVED')",
      );
      let confirmed = 0;
      for (const k of kits)
        if (
          (!requestIds || requestIds.includes(k.request_id)) &&
          !candidates.some(
            (c) =>
              c.serialNumber === k.serial_number &&
              c.warehouseId === k.warehouse_id,
          )
        ) {
          await query(
            "UPDATE supply.supply_shipment_kit SET source_confirmed=true WHERE request_id=$1 AND serial_number=$2 AND active",
            [k.request_id, k.serial_number],
          );
          confirmed++;
        }
      return confirmed;
    },
    async inbounds() {
      return (
        await query(
          'SELECT id,warehouse_id AS "warehouseId",warehouse_name AS "warehouseName",product_id AS "productId",product_name AS "productName",quantity,expected_on::text AS "expectedOn",reference,status,version,actor,created_at AS "createdAt" FROM supply.supply_inbound ORDER BY expected_on,id',
        )
      ).map((r) => ({ ...r, createdAt: iso(r.createdAt) }));
    },
    async inbound(body, catalogue) {
      const actor = text(body.actor, "Responsable"),
        at = new Date().toISOString();
      if (body.action === "plan-inbound") {
        const key = text(body.requestKey, "Identifiant de saisie");
        const [existing] = await query(
          "SELECT id FROM supply.supply_inbound WHERE request_key=$1",
          [key],
        );
        if (existing) return { id: existing.id };
        const warehouse = catalogue.warehouses.find(
            (w) => w.id === body.warehouseId,
          ),
          product = catalogue.products.find((p) => p.id === body.productId);
        if (!warehouse || !product) fail("Entrepôt ou produit inconnu.");
        const quantity = count(body.quantity);
        if (!quantity) fail("Quantité invalide.");
        // Utilise la même validation stricte des dates que les demandes.
        proposalFields(
          {
            neededOn: body.expectedOn,
            lines: [{ productId: product.id, quantity }],
          },
          catalogue,
        );
        const id = randomUUID();
        await query(
          "INSERT INTO supply.supply_inbound(id,request_key,warehouse_id,warehouse_name,product_id,product_name,quantity,expected_on,reference,actor,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11)",
          [
            id,
            key,
            warehouse.id,
            warehouse.name,
            product.id,
            product.name,
            quantity,
            body.expectedOn,
            text(body.reference, "Référence fournisseur"),
            actor,
            at,
          ],
        );
        return { id };
      }
      const [r] = await query(
        "SELECT id,status,version FROM supply.supply_inbound WHERE id=$1",
        [text(body.id, "Réception prévue")],
      );
      if (!r) fail("Réception prévue introuvable.", 404);
      if (r.status !== "PLANNED" || r.version !== body.version)
        fail("Cette réception a déjà changé.", 409);
      if (!["arrive-inbound", "cancel-inbound"].includes(body.action))
        fail("Action inconnue.");
      await query(
        "UPDATE supply.supply_inbound SET status=$1,version=version+1,actor=$2,updated_at=$3 WHERE id=$4",
        [
          body.action === "arrive-inbound" ? "ARRIVED" : "CANCELLED",
          actor,
          at,
          r.id,
        ],
      );
      return { id: r.id };
    },
  };
}
