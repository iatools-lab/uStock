import { useEffect, useRef, useState } from "react";
import { Navigate } from "react-router-dom";
import { ArrowRight, Mail, LockKeyhole, Eye, EyeOff } from "lucide-react";
import { authRequest, useAuth, homeFor } from "../auth/AuthContext.jsx";
import "../styles/auth.css";
export default function Login() {
  const auth = useAuth(),
    googleRef = useRef(null),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [visiblePassword, setVisiblePassword] = useState(false),
    [googleState, setGoogleState] = useState("loading");
  useEffect(() => {
    const previous = document.title;
    document.title = "Connexion";
    return () => {
      document.title = previous;
    };
  }, []);
  useEffect(() => {
    let live = true;
    authRequest("/api/auth/config")
      .then((config) => {
        if (!live) return;
        if (!config.googleClientId) {
          setGoogleState("unconfigured");
          return;
        }
        const initialize = () => {
          if (!live) return;
          window.google.accounts.id.initialize({
            client_id: config.googleClientId,
            nonce: config.nonce,
            callback: async ({ credential }) => {
              setError("");
              setBusy(true);
              try {
                auth.accept(
                  await authRequest("/api/auth/google", { credential }),
                );
              } catch (e) {
                setError(e.message);
              } finally {
                setBusy(false);
              }
            },
          });
          window.google.accounts.id.renderButton(googleRef.current, {
            theme: "outline",
            size: "large",
            width: Math.min(360, googleRef.current.clientWidth || 320),
            shape: "pill",
            text: "signin_with",
            locale: "fr",
          });
          setGoogleState("ready");
        };
        if (window.google?.accounts?.id) {
          initialize();
          return;
        }
        const script = document.createElement("script");
        script.src = "https://accounts.google.com/gsi/client?hl=fr";
        script.async = true;
        script.onload = initialize;
        script.onerror = () => {
          if (live) setGoogleState("error");
        };
        document.head.appendChild(script);
      })
      .catch(() => {
        if (live) setGoogleState("error");
      });
    return () => {
      live = false;
    };
  }, []);
  if (auth?.user)
    return (
      <Navigate
        to={
          auth.user.presentation
            ? "/directeur"
            : auth.user.mustChangePassword
              ? "/change-password"
              : homeFor(auth.user.role)
        }
        replace
      />
    );
  return (
    <main className="login-page">
      <section className="login-scene" aria-hidden="true">
        <img
          className="login-scene-image"
          src="/images/stock-future.webp"
          alt=""
          width="1586"
          height="992"
          fetchPriority="high"
        />
        <div className="login-scene-grid" />
        <div className="login-scene-light" />
        <span className="login-scene-corner login-scene-corner--top" />
        <span className="login-scene-corner login-scene-corner--bottom" />
        <div className="login-scene-indicators">
          <span />
          <span />
          <span />
          <i />
        </div>
      </section>
      <section className="login-card" aria-labelledby="login-heading">
        <div className="login-lock" aria-hidden="true">
          <LockKeyhole size={24} strokeWidth={1.5} />
        </div>
        <h1 id="login-heading">Connexion</h1>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            try {
              auth.accept(
                await authRequest("/api/auth/login", { email, password }),
              );
            } catch (e) {
              setError(e.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Gmail
            <span className="login-input-wrap">
              <Mail size={18} aria-hidden="true" />
              <input
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="vous@gmail.com"
                maxLength={254}
              />
            </span>
          </label>
          <label>
            Mot de passe
            <span className="login-input-wrap">
              <LockKeyhole size={18} aria-hidden="true" />
              <input
                type={visiblePassword ? "text" : "password"}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                maxLength={256}
              />
              <button
                className="password-visibility"
                type="button"
                aria-label={
                  visiblePassword
                    ? "Masquer le mot de passe"
                    : "Afficher le mot de passe"
                }
                aria-pressed={visiblePassword}
                onClick={() => setVisiblePassword((v) => !v)}
              >
                {visiblePassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </span>
          </label>
          {(error || auth?.error) && (
            <p className="auth-error" role="alert">
              {error || auth.error}
            </p>
          )}
          <button className="supply-primary" disabled={busy}>
            {busy ? "Connexion…" : "Se connecter"}
            <ArrowRight size={18} aria-hidden="true" />
          </button>
        </form>
        <div className="login-google-section">
          <div ref={googleRef} className="google-login" />
          {googleState !== "ready" && (
            <button
              type="button"
              className="google-placeholder"
              disabled
              title={
                googleState === "unconfigured"
                  ? "Connexion Google non configurée"
                  : googleState === "error"
                    ? "Connexion Google indisponible"
                    : "Chargement de Google"
              }
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                width="19"
                height="19"
              >
                <path
                  fill="#4285F4"
                  d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-1.99 3.02v2.51h3.22c1.89-1.74 2.99-4.3 2.99-7.36Z"
                />
                <path
                  fill="#34A853"
                  d="M12 22c2.7 0 4.96-.9 6.61-2.41l-3.22-2.51c-.9.6-2.05.96-3.39.96-2.6 0-4.8-1.76-5.59-4.12H3.09v2.59A10 10 0 0 0 12 22Z"
                />
                <path
                  fill="#FBBC05"
                  d="M6.41 13.92a6 6 0 0 1 0-3.84V7.49H3.09a10 10 0 0 0 0 9.02l3.32-2.59Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.96c1.47 0 2.79.5 3.83 1.5l2.87-2.87A9.6 9.6 0 0 0 12 2a10 10 0 0 0-8.91 5.49l3.32 2.59A5.99 5.99 0 0 1 12 5.96Z"
                />
              </svg>
              Se connecter avec Google
            </button>
          )}
        </div>
      </section>
    </main>
  );
}
