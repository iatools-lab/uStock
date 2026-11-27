import { useEffect, useRef, useState } from "react";
import {
  PenLine,
  Upload,
  RotateCcw,
  Check,
  ImagePlus,
  Trash2,
  ShieldCheck,
} from "lucide-react";
import { authRequest } from "../auth/AuthContext.jsx";
import "../styles/signature.css";

export default function SignatureEditor({profile}) {
  const endpoint='/api/signature'+(profile?'?profile='+encodeURIComponent(profile):'');
  const canvas = useRef(null),
    drawing = useRef(false),
    importId = useRef(0);
  const [mode, setMode] = useState("draw"),
    [saved, setSaved] = useState(null),
    [drawn, setDrawn] = useState(null),
    [uploaded, setUploaded] = useState(null),
    [fileName, setFileName] = useState("");
  const [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [importing, setImporting] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const image = mode === "draw" ? drawn : uploaded,
    preview = image || saved;
  useEffect(() => {
    let live = true;
    setSaved(null);setDrawn(null);setUploaded(null);setLoading(true);
    authRequest(endpoint)
      .then((r) => {
        if (live) setSaved(r.image);
      })
      .catch((e) => {
        if (live) setError(e.message);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
      importId.current++;
    };
  }, [endpoint]);
  function point(e) {
    const c = canvas.current,
      r = c.getBoundingClientRect();
    return [
      ((e.clientX - r.left) * c.width) / r.width,
      ((e.clientY - r.top) * c.height) / r.height,
    ];
  }
  function clear() {
    canvas.current.getContext("2d").clearRect(0, 0, 900, 300);
    setDrawn(null);
    setMessage("");
    setError("");
  }
  function finish() {
    if (!drawing.current) return;
    drawing.current = false;
    setDrawn(canvas.current.toDataURL("image/png"));
    setMessage("");
  }
  async function upload(file) {
    if (!file) return;
    setError("");
    setMessage("");
    if (
      !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
      file.size > 3 * 1024 * 1024
    ) {
      setError("Choisissez une image PNG, JPG ou WebP de moins de 3 Mo.");
      return;
    }
    const current = ++importId.current;
    setImporting(true);
    try {
      const bitmap = await createImageBitmap(file),
        c = document.createElement("canvas");
      c.width = 900;
      c.height = 300;
      const ratio = Math.min(c.width / bitmap.width, c.height / bitmap.height);
      c.getContext("2d").drawImage(
        bitmap,
        (c.width - bitmap.width * ratio) / 2,
        (c.height - bitmap.height * ratio) / 2,
        bitmap.width * ratio,
        bitmap.height * ratio,
      );
      bitmap.close();
      if (current !== importId.current) return;
      setUploaded(c.toDataURL("image/png"));
      setFileName(file.name);
    } catch {
      if (current === importId.current)
        setError("Cette image ne peut pas être ouverte.");
    } finally {
      if (current === importId.current) setImporting(false);
    }
  }
  async function save(remove = false) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await authRequest(endpoint, {
        image: remove ? null : image,
      });
      setSaved(result.image);
      if (remove) {
        clear();
        setUploaded(null);
        setFileName("");
      }
      setMessage(remove ? "Signature supprimée." : "Signature enregistrée.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const disabled = busy || loading || importing;
  return (
    <section
      className="signature-workspace"
      aria-label="Création de ma signature"
    >
      <div className="signature-intro">
        <div>
          <p className="signature-eyebrow">Vos bons de livraison</p>
          <h2>Une signature, deux façons de la créer</h2>
          <p>Dessinez ou importez, puis enregistrez.</p>
        </div>
        <span
          className={`signature-badge ${saved ? "signature-badge--saved" : ""}`}
        >
          <Check size={14} />
          {loading
            ? "Chargement…"
            : saved
              ? "Signature enregistrée"
              : "Aucune signature"}
        </span>
      </div>
      <div className="signature-layout">
        <section className="panel signature-editor">
          <div
            className="signature-methods"
            role="tablist"
            aria-label="Méthode de signature"
          >
            {[
              ["draw", "Dessiner", PenLine],
              ["upload", "Importer", Upload],
            ].map(([id, label, Icon]) => (
              <button
                key={id}
                id={`signature-tab-${id}`}
                type="button"
                role="tab"
                aria-selected={mode === id}
                aria-controls={`signature-panel-${id}`}
                disabled={disabled}
                onClick={() => {
                  setMode(id);
                  setError("");
                  setMessage("");
                }}
              >
                <Icon size={17} />
                {label}
              </button>
            ))}
          </div>
          <div
            id="signature-panel-draw"
            role="tabpanel"
            aria-labelledby="signature-tab-draw"
            hidden={mode !== "draw"}
          >
            <div className="signature-instruction">
              <strong>Dessinez dans le cadre</strong>
              <span>Avec votre souris ou votre doigt.</span>
            </div>
            <div
              className={`signature-pad ${drawn ? "signature-pad--filled" : ""}`}
            >
              <canvas
                ref={canvas}
                width={900}
                height={300}
                aria-label="Dessiner ma signature"
                onPointerDown={(e) => {
                  if (disabled) return;
                  drawing.current = true;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const ctx = canvas.current.getContext("2d");
                  ctx.beginPath();
                  const [x, y] = point(e);
                  ctx.moveTo(x, y);
                  ctx.lineTo(x + 0.1, y + 0.1);
                  ctx.strokeStyle = "#001a70";
                  ctx.lineWidth = 3;
                  ctx.lineCap = "round";
                  ctx.lineJoin = "round";
                  ctx.stroke();
                }}
                onPointerMove={(e) => {
                  if (!drawing.current) return;
                  const ctx = canvas.current.getContext("2d");
                  ctx.lineTo(...point(e));
                  ctx.stroke();
                }}
                onPointerUp={finish}
                onPointerCancel={finish}
                onLostPointerCapture={finish}
              />
              {!drawn && (
                <span className="signature-pad-hint" aria-hidden="true">
                  <PenLine size={22} />
                  Signez ici
                </span>
              )}
            </div>
            <button
              type="button"
              className="signature-reset"
              disabled={disabled || !drawn}
              onClick={clear}
            >
              <RotateCcw size={14} />
              Recommencer
            </button>
          </div>
          <div
            id="signature-panel-upload"
            role="tabpanel"
            aria-labelledby="signature-tab-upload"
            hidden={mode !== "upload"}
          >
            <div className="signature-instruction">
              <strong>Choisissez votre image de signature</strong>
              <span>Une image nette, sur fond blanc ou transparent.</span>
            </div>
            <label
              className={`signature-dropzone ${disabled ? "signature-dropzone--disabled" : ""}`}
            >
              <ImagePlus size={30} />
              <strong>
                {importing ? "Préparation de l’image…" : "Choisir une image"}
              </strong>
              <span>PNG, JPG ou WebP · 3 Mo maximum</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                aria-label="Importer ma signature"
                disabled={disabled}
                onChange={(e) => {
                  upload(e.target.files[0]);
                  e.target.value = "";
                }}
              />
            </label>
            {fileName && (
              <p className="signature-filename">
                <Check size={14} />
                {fileName}
              </p>
            )}
          </div>
          <div className="signature-save-row">
            <span>
              {image && image !== saved
                ? "Prête à enregistrer"
                : saved
                  ? "La signature enregistrée reste active."
                  : "Créez votre signature pour continuer."}
            </span>
            <button
              type="button"
              className="supply-primary"
              disabled={disabled || !image || image === saved}
              onClick={() => save()}
            >
              <Check size={16} />
              {busy ? "Enregistrement…" : "Enregistrer ma signature"}
            </button>
          </div>
          {error && (
            <p role="alert" className="supply-error">
              {error}
            </p>
          )}
          {message && (
            <p role="status" className="supply-success">
              {message}
            </p>
          )}
        </section>
        <aside className="panel signature-preview-panel">
          <div className="signature-preview-heading">
            <span>Aperçu sur le bon</span>
            <span>
              {image && image !== saved
                ? "Brouillon"
                : saved
                  ? "Enregistrée"
                  : "Vide"}
            </span>
          </div>
          <div className="signature-document">
            <div className="signature-document-heading">BON DE LIVRAISON</div>
            <div className="signature-document-lines" aria-hidden="true">
              <i />
              <i />
              <i />
            </div>
            <div className="signature-document-label">Ma signature</div>
            <div className="signature-preview">
              {preview ? (
                <img src={preview} alt="Aperçu de ma signature" />
              ) : (
                <span>Votre signature apparaîtra ici</span>
              )}
            </div>
          </div>
          <p className="signature-assurance">
            <ShieldCheck size={18} />
            <span>
              Utilisée sur vos prochains bons. Les bons déjà signés restent
              inchangés.
            </span>
          </p>
          {saved && (
            <button
              type="button"
              className="signature-delete"
              disabled={disabled}
              onClick={() => save(true)}
            >
              <Trash2 size={14} />
              Supprimer la signature enregistrée
            </button>
          )}
        </aside>
      </div>
    </section>
  );
}
