import { Navigate, Route, Routes, useLocation, Link } from "react-router-dom";
import {supplyMenus,supplyMenuPath} from './domain/supply-navigation.js';
import {profileAnalyticsMenus} from '../shared/profile-analytics.js';
import StockDashboard from "./pages/DataWorkspace.jsx";
import AnalysisAdmin from "./pages/AnalysisAdmin.jsx";
import HierarchyAdmin from './pages/HierarchyAdmin.jsx';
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
import { NavbarToolsProvider } from "./components/NavbarSlot.jsx";

export default function App({ initialSession }) {
  return (
    <AuthProvider initialSession={initialSession}>
      <NavbarToolsProvider>
        <Application />
      </NavbarToolsProvider>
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
      <Route path="/admin/hierarchie" element={<RequireRole roles={['admin']}><HierarchyAdmin/></RequireRole>}/>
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
            <OperationalWorkspace role="am" />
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
            <OperationalWorkspace role="commercial" />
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
            <OperationalWorkspace role="supply" />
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
function OperationalWorkspace({role}){
 const location=useLocation();
 const base={am:'/area-manager',commercial:'/commercial',supply:'/supply-chain'}[role];
 const path=location.pathname.slice(base.length).replace(/^\/+|\/+$/g,'');
 if(profileAnalyticsMenus[role]?.some(m=>m[0]===path))return <StockDashboard commercialStock={role==='commercial'} supplyStock={role==='supply'} analyticsMenu={path}/>;
 const aliases=role==='supply'?['preparation','livraisons','plan']:role==='am'?['approvisionnement','activite']:[];
 if(!path)return <Navigate replace to={`${base}/${supplyMenuPath(role,'')}${location.search}${location.hash}`}/>;
 if(!supplyMenus[role].some(m=>supplyMenuPath(role,m.id)===path)&&!aliases.includes(path))return <main className="route-not-found"><h1>Page introuvable</h1><Link to={`${base}/dashboard`}>Revenir au résumé</Link></main>;
 return <SupplyWorkspace key={role} role={role}/>;
}
