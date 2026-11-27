import { NavLink, useSearchParams } from "react-router-dom";
import { operationalFilterKeys } from "../domain/operational-filters.js";
import {
  LayoutDashboard,
  Boxes,
  ClipboardList,
  Truck,
  PenLine,
  Send,
  PackagePlus,
  Target,
  MapPinned,ChartNoAxesCombined,ChartColumnIncreasing,PackageSearch,
} from "lucide-react";
import { supplyMenus,supplyMenuPath } from "../domain/supply-navigation.js";

export default function SupplyNavigation({ role, managerId = "" }) {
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
      {supplyMenus[role].map((item) => {
        const query = new URLSearchParams(
          item.id==='objectifs'?[]:[...params].filter(([key]) => operationalFilterKeys.includes(key)),
        );
        if (role === "am" && managerId) query.set("managerId", managerId);
        if (item.id === "stock" && query.get("warehouseId")) {
          query.set("holderId", query.get("warehouseId"));
          query.delete("warehouseId");
        }
        const Icon =
          item.id==='carte'?MapPinned:item.id==='performance'?ChartColumnIncreasing:item.id==='previsions'?PackageSearch:item.id==='analytique'?ChartNoAxesCombined:item.id === "objectifs" ? Target : item.id === "dashboard"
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
            to={`${base}/${supplyMenuPath(role,item.id)}${query.size ? "?" + query : ""}`}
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
