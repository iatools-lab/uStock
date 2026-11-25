import NavbarSearch from "../components/NavbarSearch.jsx";
import { useEffect, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import {
  Users,
  Settings,
  ArrowLeft,
  Plus,
  RefreshCw,
  Pencil,
  KeyRound,
  Copy,
} from "lucide-react";
import { authRequest, useAuth } from "../auth/AuthContext.jsx";
import AccountMenu from "../auth/AccountMenu.jsx";
import UserSheetImport from "../components/UserSheetImport.jsx";
import RequestDialog from "../components/RequestDialog.jsx";
import "../styles/supply-workspace.css";
const roles = {
  admin: "Administrateur",
  director: "Directeur",
  supply: "Supply chain",
  commercial: "Commercial",
  am: "Area manager",
  dile: "DILE",
  shop: "Boutique",
};
export default function UsersAdmin() {
  const [importing, setImporting] = useState(false),
    [mailReady, setMailReady] = useState(false);
  const { user } = useAuth(),
    [users, setUsers] = useState([]),
    [loading, setLoading] = useState(true),
    [revision, setRevision] = useState(0),
    [search, setSearch] = useState(""),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [draft, setDraft] = useState(null),
    [reset, setReset] = useState(null),
    [temporary, setTemporary] = useState(""),
    [busy, setBusy] = useState(false),
    [managers, setManagers] = useState([]),
    [managerError, setManagerError] = useState("");
  useEffect(() => {
    let live = true;
    setLoading(true);
    authRequest("/api/users")
      .then((r) => {
        if (live) {
          setUsers(r.users);
          setMailReady(r.smtpReady);
        }
      })
      .catch((e) => {
        if (live) setError(e.message);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [revision]);
  useEffect(() => {
    if (!["am", "dile", "shop"].includes(draft?.role)) return;
    let live = true;
    setManagerError("");
    authRequest("/api/user-manager-choices")
      .then((r) => {
        if (live) setManagers(r.areaManagers);
      })
      .catch((e) => {
        if (live) setManagerError(e.message);
      });
    return () => {
      live = false;
    };
  }, [draft?.role]);
  function edit(u) {
    setError("");
    setMessage("");
    setDraft(
      u
        ? { ...u, password: "" }
        : {
            name: "",
            email: "",
            role: "commercial",
            managerId: "",
            password: "",
            active: true,
          },
    );
  }
  async function save(body) {
    setBusy(true);
    setError("");
    try {
      const result = await authRequest("/api/users", body);
      setRevision((n) => n + 1);
      if (body.action === "send-access") {
        setMessage(result.message);
        setReset(null);
      } else if (body.action === "reset-password") {
        setTemporary(result.temporaryPassword);
      } else {
        setDraft(null);
        setMessage(body.id ? "Profil mis à jour." : "Compte créé.");
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const visible = users.filter((u) =>
    `${u.name} ${u.email} ${roles[u.role]}`
      .toLocaleLowerCase("fr")
      .includes(search.toLocaleLowerCase("fr")),
  );
  return (
    <div className="role-operations role-admin supply-workspace">
      <div className="app-shell">
        <aside className="sidebar" aria-label="Administration">
          <div className="sidebar__brand">
            <div className="brand" aria-label="upOwa">
              <span className="brand__up">up</span>
              <span className="brand__o">o</span>
              <span className="brand__wa">wa</span>
              <small className="brand__tagline">tracking des kits</small>
            </div>
          </div>
          <div className="sidebar__eyebrow">Administration</div>
          <nav className="sidebar__nav">
            <NavLink className="nav-item nav-item--active" to="/admin/users">
              <Users size={19} />
              <span>Utilisateurs</span>
            </NavLink>
            <Link className="nav-item" to="/admin">
              <Settings size={19} />
              <span>Périmètre d’analyse</span>
            </Link>
            <Link className="nav-item" to="/directeur">
              <ArrowLeft size={19} />
              <span>Tableau de bord</span>
            </Link>
          </nav>
          <div className="sidebar__bottom">
            <AccountMenu />
          </div>
        </aside>
        <main className="main-content">
          <header className="topbar supply-title">
            <div>
              <p className="page-kicker">Administration</p>
              <h1>Gestion des utilisateurs</h1>
            </div>
            <div className="supply-actions">
              <NavbarSearch
                label="Rechercher un utilisateur"
                placeholder="Nom, Gmail ou rôle"
                value={search}
                onChange={setSearch}
              />
              <button
                className="secondary-button"
                onClick={() => setRevision((n) => n + 1)}
                disabled={busy}
              >
                <RefreshCw size={16} />
                Actualiser
              </button>
              <button
                className="supply-primary"
                onClick={() => edit()}
                disabled={busy}
              >
                <Plus size={16} />
                Nouvel utilisateur
              </button>
              <button
                className="secondary-button"
                disabled={busy}
                onClick={() => setImporting(true)}
              >
                Importer Google Sheets
              </button>
            </div>
          </header>
          <div className="overview-kpis supply-kpis supply-kpis--four">
            {[
              ["Utilisateurs", users.length],
              ["Comptes actifs", users.filter((u) => u.active).length],
              ["Area managers", users.filter((u) => u.role === "am").length],
              ["Comptes désactivés", users.filter((u) => !u.active).length],
            ].map(([label, value]) => (
              <article className="overview-metric" key={label}>
                <div>
                  <span>{label}</span>
                  <Users size={18} />
                </div>
                <strong>{value}</strong>
              </article>
            ))}
          </div>

          {loading && <p role="status">Chargement des utilisateurs…</p>}
          {message && (
            <p className="supply-success" role="status">
              {message}
            </p>
          )}
          {error && !draft && !reset && (
            <p className="supply-error" role="alert">
              {error}
            </p>
          )}
          <section className="panel supply-request-table-panel">
            <div className="supply-table-scroll">
              <table className="supply-table">
                <thead>
                  <tr>
                    {[
                      "Nom",
                      "Gmail",
                      "Rôle",
                      "Réseau AM",
                      "État",
                      "Actions",
                    ].map((h) => (
                      <th key={h} scope="col">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <strong>{u.name}</strong>
                        {u.id === user.id && <small>Votre compte</small>}
                      </td>
                      <td>
                        {u.email}
                        <small>
                          {u.googleConnected
                            ? "Google connecté"
                            : u.passwordEnabled
                              ? "Mot de passe"
                              : "Google uniquement"}
                        </small>
                      </td>
                      <td>{roles[u.role]}</td>
                      <td>{u.managerId || "—"}</td>
                      <td>
                        {u.active ? "Actif" : "Désactivé"}
                        {u.mustChangePassword && (
                          <small>Mot de passe à changer</small>
                        )}
                      </td>
                      <td>
                        <div className="supply-inline-actions">
                          <button
                            className="secondary-button"
                            disabled={busy}
                            onClick={() => edit(u)}
                          >
                            <Pencil size={15} />
                            Modifier
                          </button>
                          <button
                            className="secondary-button"
                            disabled={busy || u.id === user.id}
                            onClick={() => {
                              setError("");
                              setTemporary("");
                              setReset(u);
                            }}
                          >
                            <KeyRound size={15} />
                            Réinitialiser le mot de passe
                          </button>
                          <button
                            className="secondary-button"
                            disabled={
                              busy ||
                              !mailReady ||
                              u.id === user.id ||
                              !u.active
                            }
                            onClick={() => {
                              setError("");
                              setTemporary("");
                              setReset({ ...u, sendAccess: true });
                            }}
                          >
                            Envoyer les accès
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!visible.length && !loading && (
                    <tr>
                      <td colSpan={6}>
                        Aucun utilisateur pour cette recherche.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </main>
      </div>
      {importing && (
        <UserSheetImport
          onClose={() => setImporting(false)}
          onImported={() => setRevision((n) => n + 1)}
        />
      )}
      {draft && (
        <RequestDialog
          title={draft.id ? "Modifier le profil" : "Nouvel utilisateur"}
          busy={busy}
          onClose={() => setDraft(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save({ ...draft, action: draft.id ? "update" : "create" });
            }}
          >
            <div className="supply-form-grid">
              <label>
                Nom complet
                <input
                  required
                  maxLength={200}
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </label>
              <label>
                Gmail
                <input
                  type="email"
                  required
                  maxLength={254}
                  value={draft.email}
                  onChange={(e) =>
                    setDraft({ ...draft, email: e.target.value })
                  }
                />
              </label>
              <label>
                Rôle
                <select
                  aria-label="Rôle"
                  value={draft.role}
                  disabled={draft.id === user.id}
                  onChange={(e) =>
                    setDraft({ ...draft, role: e.target.value, managerId: "" })
                  }
                >
                  {Object.entries(roles).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {["am", "dile", "shop"].includes(draft.role) && (
                <label>
                  {draft.role === "am"
                    ? "Réseau de l’Area manager"
                    : "Destinataire à rattacher"}
                  <select
                    required
                    aria-label={
                      draft.role === "am"
                        ? "Réseau de l’Area manager"
                        : "Destinataire à rattacher"
                    }
                    value={draft.managerId || ""}
                    onChange={(e) =>
                      setDraft({ ...draft, managerId: e.target.value })
                    }
                  >
                    <option value="">Choisir le réseau</option>
                    {managers
                      .filter((m) => !m.type || m.type === draft.role)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} · {m.id}
                        </option>
                      ))}
                  </select>
                  {managerError && <small role="alert">{managerError}</small>}
                </label>
              )}
              {!draft.id && (
                <label>
                  Mot de passe temporaire
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={256}
                    value={draft.password}
                    onChange={(e) =>
                      setDraft({ ...draft, password: e.target.value })
                    }
                  />
                  <small>
                    Laissez vide pour une connexion Google uniquement. Sinon, au
                    moins 12 caractères ; changement requis à la première
                    connexion.
                  </small>
                </label>
              )}
              <label>
                État
                <select
                  aria-label="État"
                  value={String(draft.active)}
                  disabled={draft.id === user.id}
                  onChange={(e) =>
                    setDraft({ ...draft, active: e.target.value === "true" })
                  }
                >
                  <option value="true">Actif</option>
                  <option value="false">Désactivé</option>
                </select>
              </label>
            </div>
            {error && (
              <p role="alert" className="supply-error">
                {error}
              </p>
            )}
            <div className="supply-detail-actions">
              <button className="supply-primary" disabled={busy}>
                Enregistrer le profil
              </button>
              <button
                type="button"
                className="secondary-button"
                disabled={busy}
                onClick={() => setDraft(null)}
              >
                Annuler
              </button>
            </div>
          </form>
        </RequestDialog>
      )}
      {reset && (
        <RequestDialog
          title="Réinitialiser le mot de passe"
          busy={busy}
          onClose={() => {
            setReset(null);
            setTemporary("");
          }}
        >
          <p>
            <strong>{reset.name}</strong> · {reset.email}
          </p>
          {temporary ? (
            <>
              <p>
                Communiquez ce mot de passe temporaire à l’utilisateur. Il devra
                le changer à sa prochaine connexion.
              </p>
              <label>
                Mot de passe temporaire
                <input readOnly value={temporary} />
              </label>
              <button
                className="secondary-button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(temporary);
                    setMessage("Mot de passe copié.");
                  } catch {
                    setError("Sélectionnez le mot de passe pour le copier.");
                  }
                }}
              >
                <Copy size={15} />
                Copier
              </button>
            </>
          ) : (
            <>
              <p>
                Les sessions de cet utilisateur seront fermées et un nouveau mot
                de passe temporaire sera généré.
              </p>
              <button
                className="supply-reject"
                disabled={busy}
                onClick={() =>
                  save({
                    action: reset.sendAccess ? "send-access" : "reset-password",
                    id: reset.id,
                    version: reset.version,
                  })
                }
              >
                {reset.sendAccess
                  ? "Réinitialiser et envoyer les accès"
                  : "Confirmer la réinitialisation"}
              </button>
            </>
          )}
          {error && (
            <p role="alert" className="supply-error">
              {error}
            </p>
          )}
        </RequestDialog>
      )}
    </div>
  );
}
