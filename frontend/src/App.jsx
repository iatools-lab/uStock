import { Navigate, Route, Routes } from "react-router-dom";
import StockDashboard from "./pages/DataWorkspace.jsx";
import AnalysisAdmin from "./pages/AnalysisAdmin.jsx";
import SupplyWorkspace from "./pages/SupplyWorkspace.jsx";
import {
  AuthProvider,
  RequireRole,
  useAuth,
  homeFor,
} from "./auth/AuthContext.jsx";
import Login from "./pages/Login.jsx";
import ChangePassword from "./pages/ChangePassword.jsx";
import UsersAdmin from "./pages/UsersAdmin.jsx";
import ReceiverWorkspace from "./pages/ReceiverWorkspace.jsx";

export default function App({ initialSession }) {
  return (
    <AuthProvider initialSession={initialSession}>
      <Application />
    </AuthProvider>
  );
}
function Start() {
  const auth = useAuth();
  if (auth.loading) return <p role="status">Chargement…</p>;
  return (
    <Navigate
      to={
        auth.user?.presentation
          ? "/directeur"
          : auth.user
            ? homeFor(auth.user.role)
            : "/login"
      }
      replace
    />
  );
}
function Application() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/change-password" element={<ChangePassword />} />
      <Route
        path="/receptions"
        element={
          <RequireRole roles={["admin", "am", "dile", "shop"]}>
            <ReceiverWorkspace />
          </RequireRole>
        }
      />
      <Route
        path="/admin"
        element={
          <RequireRole roles={["admin"]}>
            <AnalysisAdmin />
          </RequireRole>
        }
      />
      <Route
        path="/admin/users"
        element={
          <RequireRole roles={["admin"]}>
            <UsersAdmin />
          </RequireRole>
        }
      />
      <Route
        path="/area-manager/*"
        element={
          <RequireRole roles={["admin", "am"]}>
            <SupplyWorkspace key="am" role="am" />
          </RequireRole>
        }
      />
      <Route
        path="/commercial/stock"
        element={
          <RequireRole roles={["admin", "commercial"]}>
            <StockDashboard commercialStock />
          </RequireRole>
        }
      />
      <Route
        path="/commercial/*"
        element={
          <RequireRole roles={["admin", "commercial"]}>
            <SupplyWorkspace key="commercial" role="commercial" />
          </RequireRole>
        }
      />
      <Route
        path="/supply-chain/stock"
        element={
          <RequireRole roles={["admin", "supply"]}>
            <StockDashboard supplyStock />
          </RequireRole>
        }
      />
      <Route
        path="/supply-chain/*"
        element={
          <RequireRole roles={["admin", "supply"]}>
            <SupplyWorkspace key="supply" role="supply" />
          </RequireRole>
        }
      />
      <Route path="/" element={<Start />} />
      <Route
        path="/directeur/*"
        element={
          <RequireRole roles={["admin", "director"]}>
            <StockDashboard />
          </RequireRole>
        }
      />
      <Route path="*" element={<Start />} />
    </Routes>
  );
}
