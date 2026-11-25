import { useState } from "react";
import RequestDialog from "./RequestDialog.jsx";
import { authRequest } from "../auth/AuthContext.jsx";
export default function UserSheetImport({ onClose, onImported }) {
  const [spreadsheet, setSpreadsheet] = useState(""),
    [sheet, setSheet] = useState("Utilisateurs"),
    [preview, setPreview] = useState(null),
    [result, setResult] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [progress, setProgress] = useState("");
  async function action(name) {
    setBusy(true);
    setError("");
    try {
      if (name === "import-preview") {
        setPreview(
          await authRequest("/api/users", { action: name, spreadsheet, sheet }),
        );
        setResult(null);
      } else {
        const pending = preview.rows
            .filter((r) => r.status === "NEW")
            .map((r) => r.email),
          results = [];
        let current = preview;
        for (let offset = 0; offset < pending.length; offset += 5) {
          if (offset)
            current = await authRequest("/api/users", {
              action: "import-preview",
              spreadsheet,
              sheet,
            });
          setProgress(`${offset} / ${pending.length} comptes traités`);
          const batch = await authRequest("/api/users", {
            action: "import-execute",
            spreadsheet,
            sheet,
            fingerprint: current.fingerprint,
            emails: pending.slice(offset, offset + 5),
          });
          results.push(...batch.results);
          setResult({ results: [...results] });
          onImported();
        }
        setProgress(`${pending.length} / ${pending.length} comptes traités`);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const states = {
    NEW: "À créer",
    EXISTS: "Déjà présent — ignoré",
    INVALID: "À corriger",
    SENT: "Compte créé, e-mail envoyé",
    MAIL_FAILED: "Compte créé, envoi à relancer",
    FAILED: "Non créé",
  };
  return (
    <RequestDialog
      title="Importer depuis Google Sheets"
      busy={busy}
      onClose={onClose}
    >
      <p>
        Colonnes :{" "}
        <strong>Nom, Email (ou Gmail), Rôle, Matricule destinataire</strong>. Le
        matricule est requis pour les Area managers, DILE et boutiques. Les
        comptes existants sont ignorés.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          action("import-preview");
        }}
      >
        <label>
          Lien du Google Sheet
          <input
            required
            value={spreadsheet}
            onChange={(e) => {
              setSpreadsheet(e.target.value);
              setPreview(null);
              setResult(null);
            }}
            placeholder="https://docs.google.com/spreadsheets/d/…"
          />
        </label>
        <label>
          Nom de l’onglet
          <input
            required
            maxLength={100}
            value={sheet}
            onChange={(e) => {
              setSheet(e.target.value);
              setPreview(null);
              setResult(null);
            }}
          />
        </label>
        <div className="supply-detail-actions">
          <button className="secondary-button" disabled={busy || !spreadsheet}>
            Afficher l’aperçu
          </button>
        </div>
      </form>
      {error && (
        <p className="supply-error" role="alert">
          {error}
        </p>
      )}
      {progress && <p role="status">{progress}</p>}
      {preview && !result && (
        <>
          <div className="supply-table-scroll">
            <table className="supply-table">
              <thead>
                <tr>
                  <th>Nom</th>
                  <th>Email</th>
                  <th>Rôle</th>
                  <th>Contrôle</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((r, i) => (
                  <tr key={i}>
                    <td>{r.name}</td>
                    <td>{r.email}</td>
                    <td>{r.role}</td>
                    <td>{r.error || states[r.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!preview.smtpReady && (
            <p className="supply-error">
              Configurez l’envoi SMTP avant de créer les comptes et envoyer
              leurs accès.
            </p>
          )}
          <button
            className="supply-primary"
            disabled={
              busy ||
              !preview.smtpReady ||
              preview.rows.some((r) => r.status === "INVALID") ||
              !preview.rows.some((r) => r.status === "NEW")
            }
            onClick={() => action("import-execute")}
          >
            {busy
              ? "Création et envoi…"
              : "Créer les comptes et envoyer les accès"}
          </button>
        </>
      )}
      {result && (
        <>
          <h3>Résultat de l’import</h3>
          <ul>
            {result.results.map((r, i) => (
              <li key={i}>
                {r.email} : {r.error || states[r.status]}
              </li>
            ))}
          </ul>
          <p>
            Les accès non reçus peuvent être renvoyés depuis la fiche
            utilisateur.
          </p>
        </>
      )}
    </RequestDialog>
  );
}
