import { Link, NavLink, useSearchParams } from "react-router-dom";
import { operationalFilterKeys } from "../domain/operational-filters.js";
import {
  ArrowLeft,
  LayoutDashboard,
  Boxes,
  ClipboardList,
  Truck,
  PenLine,
  Send,
  PackagePlus,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext.jsx";
import { supplyMenus } from "../domain/supply-navigation.js";

export default function SupplyNavigation({ role, managerId = "" }) {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const base = {
    am: "/area-manager",
    commercial: "/commercial",
    supply: "/supply-chain",
  }[role];
  return (
    <nav
      className="sidebar__nav role-menu"
      aria-label="Menu des approvisionnements"
    >
      {user.role === "admin" && (
        <Link className="nav-item" to="/directeur" title="Tableau de bord">
          <ArrowLeft size={19} />
          <span>Tableau de bord</span>
        </Link>
      )}
      {supplyMenus[role].map((item) => {
        const query = new URLSearchParams(
          [...params].filter(([key]) => operationalFilterKeys.includes(key)),
        );
        if (role === "am" && managerId) query.set("managerId", managerId);
        if (item.id === "stock" && query.get("warehouseId")) {
          query.set("holderId", query.get("warehouseId"));
          query.delete("warehouseId");
        }
        const Icon =
          item.id === "dashboard"
            ? LayoutDashboard
            : item.id === "signature"
              ? PenLine
              : item.id === "stock" || (role === "am" && item.id === "")
                ? Boxes
                : item.id === "besoins"
                  ? ClipboardList
                  : item.id === "approvisionnement"
                    ? Send
                    : item.id === "livraisons"
                      ? Truck
                      : PackagePlus;
        return (
          <NavLink
            key={item.id}
            className={({ isActive }) =>
              `nav-item ${isActive ? "nav-item--active" : ""}`
            }
            to={`${base}${item.id ? "/" + item.id : ""}${query.size ? "?" + query : ""}`}
            end
            title={item.label}
          >
            <Icon size={19} />
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}
