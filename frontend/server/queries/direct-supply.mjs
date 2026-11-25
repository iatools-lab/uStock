import { randomUUID } from "node:crypto";
import {
  SupplyError,
  text,
  count,
  note,
  productLines,
} from "../supply-store.mjs";
const fail = (message, status = 400) => {
  throw new SupplyError(message, status);
};
export async function querySupplyRecipients(client) {
  return (
    await client.query(`SELECT agent_number AS id,agent_name AS name,
    CASE upper(trim(role)) WHEN 'AREA MANAGER' THEN 'am' WHEN 'DILE' THEN 'dile' WHEN 'POINT RELAIS' THEN 'shop' END AS type
    FROM bi_schema.dim_agents WHERE upper(trim(role)) IN ('AREA MANAGER','DILE','POINT RELAIS') AND agent_number IS NOT NULL AND agent_name IS NOT NULL ORDER BY agent_name`)
  ).rows;
}
// Toutes les écritures de ce dépôt passent par supply-postgres.mjs : localhost/ukit uniquement.
export function directRepository(client) {
  const q = async (sql, args = []) => (await client.query(sql, args)).rows;
  async function list(scope, requestIds = null) {
    const conditions = [],
      args = [];
    if (scope) {
      args.push(scope.type, scope.id);
      conditions.push("recipient_type=$1 AND recipient_id=$2");
    }
    if (requestIds) {
      args.push(requestIds);
      conditions.push(`request_id=ANY($${args.length}::uuid[])`);
    }
    const rows = await q(
      `SELECT sender_signature AS "senderSignature",receiver_signature AS "receiverSignature",id,request_id AS "requestId",recipient_type AS "recipientType",recipient_id AS "recipientId",recipient_name AS "recipientName",warehouse_id AS "warehouseId",warehouse_name AS "warehouseName",sender,status,version,sent_at AS "sentAt",received_at AS "receivedAt",received_by AS "receivedBy",receipt_note AS "receiptNote" FROM supply.direct_shipment${conditions.length ? " WHERE " + conditions.join(" AND ") : ""} ORDER BY sent_at DESC,id DESC`,
      args,
    );
    if (!rows.length) return [];
    const lines = await q(
      'SELECT shipment_id,product_id AS "productId",product_name AS "productName",sent,received FROM supply.direct_line WHERE shipment_id=ANY($1::uuid[]) ORDER BY product_name',
      [rows.map((r) => r.id)],
    );
    const grouped = new Map();
    for (const { shipment_id, ...line } of lines) {
      if (!grouped.has(shipment_id)) grouped.set(shipment_id, []);
      grouped.get(shipment_id).push(line);
    }
    return rows.map((r) => ({
      ...r,
      lines: grouped.get(r.id) || [],
    }));
  }
  return {
    directList: list,
    directReservations: () =>
      q(
        'SELECT s.warehouse_id AS "warehouseId",k.product_id AS "productId",count(*)::int quantity FROM supply.direct_shipment s JOIN supply.direct_kit k ON k.shipment_id=s.id WHERE NOT k.source_confirmed GROUP BY 1,2',
      ),
    async directSend(body, catalogue, candidates) {
      const key = text(body.requestKey, "Identifiant de saisie");
      const [existing] = await q(
        "SELECT id FROM supply.direct_shipment WHERE request_key=$1",
        [key],
      );
      if (existing) return (await list()).find((r) => r.id === existing.id);
      let request;
      if (body.requestId) {
        [request] = await q(
          "SELECT * FROM supply.supply_request WHERE id=$1 FOR UPDATE",
          [text(body.requestId, "Demande")],
        );
        if (!request || request.status !== "APPROVED")
          fail(
            "Cette demande n’est plus disponible pour un envoi. Actualisez.",
            409,
          );
        if (
          body.recipientType !== "am" ||
          body.recipientId !== request.manager_id ||
          body.warehouseId !== request.warehouse_id
        )
          fail(
            "Le destinataire et l’entrepôt doivent correspondre à la demande validée.",
            409,
          );
        const approved = await q(
          "SELECT product_id,approved FROM supply.supply_line WHERE request_id=$1 AND approved>0",
          [request.id],
        );
        if (
          !Array.isArray(body.lines) ||
          body.lines.length !== approved.length ||
          approved.some(
            (l) =>
              !body.lines.some(
                (b) =>
                  b.productId === l.product_id &&
                  Number(b.quantity) === l.approved,
              ),
          )
        )
          fail(
            "Les produits et quantités doivent correspondre à la demande validée.",
            409,
          );
      }
      const recipient = catalogue.recipients.find(
          (r) => r.id === body.recipientId && r.type === body.recipientType,
        ),
        warehouse = catalogue.warehouses.find((w) => w.id === body.warehouseId);
      if (!recipient) fail("Choisissez un destinataire du référentiel.");
      if (!warehouse) fail("Choisissez un entrepôt source.");
      const actor = text(body.actor, "Expéditeur");
      const lines = productLines(body.lines, catalogue);
      // Transfert atomique de la réservation de la demande vers l’expédition.
      // Le verrou transactionnel du store protège aussi les envois sans demande.
      if (request)
        await q(
          "UPDATE supply.supply_request SET status='SHIPPED',version=version+1,updated_at=now() WHERE id=$1",
          [request.id],
        );
      const held = await q(
          `SELECT serial_number FROM supply.supply_shipment_kit WHERE active UNION SELECT serial_number FROM supply.direct_kit`,
        ),
        taken = new Set(held.map((k) => k.serial_number));
      const reserved = await q(
        `SELECT product_id,sum(quantity)::int quantity FROM (
        SELECT product_id,quantity FROM supply.reservations WHERE warehouse_id=$1
        UNION ALL SELECT k.product_id,count(*)::bigint FROM supply.direct_kit k JOIN supply.direct_shipment s ON s.id=k.shipment_id WHERE s.warehouse_id=$1 AND NOT k.source_confirmed GROUP BY k.product_id
      ) r GROUP BY product_id`,
        [warehouse.id],
      );
      const selected = [];
      for (const l of lines) {
        const physical =
          catalogue.stock.find(
            (s) =>
              s.warehouseId === warehouse.id && s.productId === l.productId,
          )?.quantity || 0;
        const free = Math.max(
          0,
          physical -
            (reserved.find((s) => s.product_id === l.productId)?.quantity || 0),
        );
        const kits = candidates
          .filter(
            (k) =>
              k.warehouseId === warehouse.id &&
              k.productId === l.productId &&
              !taken.has(k.serialNumber),
          )
          .slice(0, l.requested);
        if (l.requested > free || kits.length !== l.requested)
          fail(`Stock insuffisant pour ${l.productName}. Actualisez.`, 409);
        for (const k of kits) {
          taken.add(k.serialNumber);
          selected.push(k);
        }
      }
      const id = randomUUID();
      await q(
        "INSERT INTO supply.direct_shipment(id,request_key,recipient_type,recipient_id,recipient_name,warehouse_id,warehouse_name,sender,request_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        [
          id,
          key,
          recipient.type,
          recipient.id,
          recipient.name,
          warehouse.id,
          warehouse.name,
          actor,
          request?.id || null,
        ],
      );
      for (const l of lines)
        await q(
          "INSERT INTO supply.direct_line(shipment_id,product_id,product_name,sent) VALUES($1,$2,$3,$4)",
          [id, l.productId, l.productName, l.requested],
        );
      await q(
        "UPDATE supply.direct_shipment SET sender_signature=$1 WHERE id=$2",
        [body.signatureImage || null, id],
      );
      for (const k of selected)
        await q(
          "INSERT INTO supply.direct_kit(shipment_id,product_id,serial_number) VALUES($1,$2,$3)",
          [id, k.productId, k.serialNumber],
        );
      await q(
        "INSERT INTO supply.direct_history(shipment_id,actor,action) VALUES($1,$2,'SHIPPED')",
        [id, actor],
      );
      if (request)
        await q(
          "INSERT INTO supply.supply_history(request_id,action,actor,note,created_at) VALUES($1,'SHIPPED',$2,$3,now())",
          [request.id, actor, `Expédition ${id}`],
        );
      return (await list()).find((r) => r.id === id);
    },
    async directReceive(body, scope) {
      const [r] = await q("SELECT * FROM supply.direct_shipment WHERE id=$1", [
        text(body.id, "Expédition"),
      ]);
      if (!r || r.recipient_type !== scope.type || r.recipient_id !== scope.id)
        fail("Cette expédition ne vous est pas destinée.", 403);
      if (r.version !== body.version || r.status !== "SHIPPED")
        fail("Cette expédition a déjà été réceptionnée ou modifiée.", 409);
      const lines = await q(
        "SELECT product_id,sent FROM supply.direct_line WHERE shipment_id=$1",
        [r.id],
      );
      if (!Array.isArray(body.lines) || body.lines.length !== lines.length)
        fail("Comptez chaque produit avant de valider.");
      const quantities = new Map();
      let discrepancy = false;
      for (const l of body.lines) {
        if (
          quantities.has(l.productId) ||
          !lines.some((p) => p.product_id === l.productId)
        )
          fail("Produit inconnu ou répété.");
        const quantity = count(l.quantity);
        quantities.set(l.productId, quantity);
        discrepancy ||=
          quantity !== lines.find((p) => p.product_id === l.productId).sent;
      }
      const message = note(body.note || ""),
        actor = text(body.actor, "Réceptionnaire");
      if (discrepancy && !message) fail("Précisez les écarts constatés.");
      for (const l of lines)
        await q(
          "UPDATE supply.direct_line SET received=$1 WHERE shipment_id=$2 AND product_id=$3",
          [quantities.get(l.product_id), r.id, l.product_id],
        );
      const status = discrepancy ? "DISPUTED" : "RECEIVED";
      await q(
        "UPDATE supply.direct_shipment SET receiver_signature=$1 WHERE id=$2",
        [body.signatureImage || null, r.id],
      );
      await q(
        "UPDATE supply.direct_shipment SET status=$1,version=version+1,received_at=now(),received_by=$2,receipt_note=$3 WHERE id=$4",
        [status, actor, message, r.id],
      );
      await q(
        "INSERT INTO supply.direct_history(shipment_id,actor,action,note) VALUES($1,$2,$3,$4)",
        [r.id, actor, status, message],
      );
      if (r.request_id) {
        await q(
          "UPDATE supply.supply_request SET status=$1,version=version+1,updated_at=now() WHERE id=$2",
          [status, r.request_id],
        );
        await q(
          "INSERT INTO supply.supply_history(request_id,action,actor,note,created_at) VALUES($1,$2,$3,$4,now())",
          [r.request_id, status, actor, message],
        );
      }
      return (await list(scope)).find((s) => s.id === r.id);
    },
    async directReconcile(candidates, ids) {
      const kits = await q(
        "SELECT k.serial_number,k.shipment_id,s.warehouse_id FROM supply.direct_kit k JOIN supply.direct_shipment s ON s.id=k.shipment_id WHERE NOT k.source_confirmed AND k.shipment_id=ANY($1::uuid[])",
        [ids],
      );
      for (const k of kits)
        if (
          !candidates.some(
            (c) =>
              c.serialNumber === k.serial_number &&
              c.warehouseId === k.warehouse_id,
          )
        )
          await q(
            "UPDATE supply.direct_kit SET source_confirmed=true WHERE serial_number=$1",
            [k.serial_number],
          );
    },
  };
}
