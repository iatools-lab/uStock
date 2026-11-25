import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
export default function NavbarSlot({ children }) {
  const [target, setTarget] = useState(null);
  useEffect(
    () => setTarget(document.querySelector(".topbar [data-navbar-tools]")),
    [],
  );
  return target ? createPortal(children, target) : children;
}
