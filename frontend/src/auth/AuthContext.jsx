import { createContext, useContext, useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
const Context = createContext(null);
let csrf = "";
export async function authFetch(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      ...options.headers,
      ...(options.method && options.method !== "GET"
        ? { "X-CSRF-Token": csrf }
        : {}),
    },
  });
  if (typeof window !== "undefined" && response.status === 401)
    window.dispatchEvent(new Event("ustock:session-expired"));
  if (typeof window !== "undefined" && response.status === 428)
    window.dispatchEvent(new Event("ustock:password-required"));
  return response;
}
export async function authRequest(path, body) {
  const response = await authFetch(path, {
    cache: "no-store",
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Action indisponible.");
  return data;
}
export const homeFor = (role) =>
  ({
    admin: "/admin/users",
    director: "/directeur",
    supply: "/supply-chain/dashboard",
    commercial: "/commercial/dashboard",
    am: "/area-manager/dashboard",
    dile: "/receptions",
    shop: "/receptions",
  })[role] || "/login";
export function AuthProvider({ children, initialSession }) {
  const [state, setState] = useState(
    initialSession || { loading: true, user: null },
  );
  function accept(data) {
    csrf = data.csrf || "";
    setState({ ...data, loading: false });
  }
  useEffect(() => {
    if (initialSession) {
      csrf = initialSession.csrf || "";
      return;
    }
    let live = true;
    authRequest("/api/auth/session")
      .then((d) => {
        if (live) accept(d);
      })
      .catch(() => {
        if (live)
          setState({
            user: null,
            loading: false,
            error: "Connexion au serveur indisponible.",
          });
      });
    return () => {
      live = false;
    };
  }, [initialSession]);
  useEffect(() => {
    const expired = () => accept({ user: null }),
      reset = () =>
        setState((s) => ({
          ...s,
          user: s.user ? { ...s.user, mustChangePassword: true } : null,
        }));
    window.addEventListener("ustock:session-expired", expired);
    window.addEventListener("ustock:password-required", reset);
    return () => {
      window.removeEventListener("ustock:session-expired", expired);
      window.removeEventListener("ustock:password-required", reset);
    };
  }, []);
  async function logout() {
    try {
      await authRequest("/api/auth/logout", {});
    } finally {
      accept({ user: null });
    }
  }
  return (
    <Context.Provider value={{ ...state, accept, logout }}>
      {children}
    </Context.Provider>
  );
}
export const useAuth = () => useContext(Context);
export function RequireRole({ roles, children }) {
  const auth = useAuth(),
    location = useLocation();
  if (auth?.loading)
    return (
      <p className="auth-loading" role="status">
        Chargement de votre session…
      </p>
    );
  if (!auth?.user)
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (auth.user.mustChangePassword)
    return <Navigate to="/change-password" replace />;
  if (!roles.includes(auth.user.role))
    return <Navigate to={homeFor(auth.user.role)} replace />;
  return children;
}
