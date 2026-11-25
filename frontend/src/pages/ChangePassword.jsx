import { useState } from "react";
import { Navigate } from "react-router-dom";
import { authRequest, useAuth } from "../auth/AuthContext.jsx";
import "../styles/auth.css";
export default function ChangePassword() {
  const auth = useAuth(),
    [currentPassword, setCurrent] = useState(""),
    [password, setPassword] = useState(""),
    [confirmation, setConfirmation] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  if (auth?.loading) return <p role="status">Chargement…</p>;
  if (!auth?.user) return <Navigate to="/login" replace />;
  return (
    <main className="password-page">
      <section className="login-card">
        <h1>
          {auth.user.mustChangePassword
            ? "Choisissez votre mot de passe"
            : "Changer mon mot de passe"}
        </h1>
        <p>{auth.user.email}</p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (password !== confirmation) {
              setError("Les mots de passe ne correspondent pas.");
              return;
            }
            setBusy(true);
            setError("");
            try {
              await authRequest("/api/auth/password", {
                currentPassword,
                password,
              });
              auth.accept({ user: null });
            } catch (e) {
              setError(e.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {!auth.user.mustChangePassword && (
            <label>
              Mot de passe actuel
              <input
                type="password"
                autoComplete="current-password"
                required
                value={currentPassword}
                onChange={(e) => setCurrent(e.target.value)}
              />
            </label>
          )}
          <label>
            Nouveau mot de passe
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={12}
              maxLength={256}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <label>
            Confirmer le mot de passe
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={12}
              maxLength={256}
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
            />
          </label>
          <small>Au moins 12 caractères.</small>
          {error && (
            <p role="alert" className="auth-error">
              {error}
            </p>
          )}
          <button className="supply-primary" disabled={busy}>
            Enregistrer et me reconnecter
          </button>
        </form>
      </section>
    </main>
  );
}
