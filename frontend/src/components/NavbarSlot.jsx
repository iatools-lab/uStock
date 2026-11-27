import { createContext, useContext, useMemo, useState } from "react";
import { createPortal } from "react-dom";

const NavbarContext = createContext(null);
export function NavbarToolsProvider({ children }) {
  const [target, setTarget] = useState(null);
  const value = useMemo(() => ({ target, setTarget }), [target]);
  return (
    <NavbarContext.Provider value={value}>{children}</NavbarContext.Provider>
  );
}
export function NavbarToolsMount({ children, className = "" }) {
  const context = useContext(NavbarContext);
  return (
    <div
      ref={context?.setTarget}
      className={`navbar-tools ${className}`}
      data-navbar-tools
    >
      {children}
    </div>
  );
}
export default function NavbarSlot({ children }) {
  const context = useContext(NavbarContext);
  return context?.target ? createPortal(children, context.target) : null;
}
