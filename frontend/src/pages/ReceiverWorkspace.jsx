import { Link } from "react-router-dom";
import { Truck } from "lucide-react";
import DirectSupply from "../components/DirectSupply.jsx";
import { NavbarToolsMount } from "../components/NavbarSlot.jsx";
import AccountMenu from "../auth/AccountMenu.jsx";
import { useAuth } from "../auth/AuthContext.jsx";
import "../styles/supply-workspace.css";
export default function ReceiverWorkspace() {
  const { user } = useAuth();
  return (
    <div className="role-operations supply-workspace">
      <div className="app-shell">
        <aside className="sidebar">
          <div className="sidebar__brand">
            <span className="sidebar-wordmark">uStock</span>
          </div>
          <nav className="sidebar__nav">
            <Link className="nav-item nav-item--active" to="/receptions">
              <Truck size={19} />
              <span>Mes approvisionnements</span>
            </Link>
            {user.role === "admin" && (
              <Link className="nav-item" to="/supply-chain/approvisionnement">
                Supply chain
              </Link>
            )}
          </nav>
          <div className="sidebar__bottom">
            <AccountMenu />
          </div>
        </aside>
        <main className="main-content">
          <header className="topbar">
            <div>
              
              <h1>Mes approvisionnements</h1>
            </div>
            <NavbarToolsMount />
          </header>
          <DirectSupply />
        </main>
      </div>
    </div>
  );
}
