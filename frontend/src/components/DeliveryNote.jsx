import { useState } from "react";
import { FileDown } from "lucide-react";
import {
  deliveryShipment,
  createDeliveryNote,
  hasDeliverySignature,
} from "../domain/delivery-note.js";

export default function DeliveryNote({ shipment, request }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const source =
    shipment || (request && deliveryShipment(request.fullRequest || request));
  if (!source?.sentAt || !source.lines?.length) return null;
  return (
    <div>
      <button
        type="button"
        className="secondary-button supply-row-action"
        disabled={busy || !hasDeliverySignature(source)}
        aria-label="Télécharger le bon de livraison"
        title="Télécharger le bon de livraison PDF"
        onClick={async (event) => {
          event.stopPropagation();
          setBusy(true);
          setError("");
          try {
            const doc = await createDeliveryNote(source);
            doc.save(
              `Bon-de-livraison-${String(source.id).replace(/[^a-zA-Z0-9-]/g, "")}.pdf`,
            );
          } catch {
            setError("Téléchargement indisponible. Réessayez.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <FileDown size={15} />
        {busy ? "Téléchargement…" : "Bon de livraison"}
      </button>
      {!hasDeliverySignature(source)&&<small>Signature requise sur cette livraison pour télécharger le bon.</small>}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
