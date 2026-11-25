import { useNavigate } from "react-router-dom";
import { LogOut } from "lucide-react";
import { useAuth } from "./AuthContext.jsx";
export default function AccountMenu() {
  const auth = useAuth(),
    navigate = useNavigate();
  if (!auth?.user) return null;
  return (
    <div className="account-menu">
      <button
        type="button"
        title="Se déconnecter"
        onClick={async () => {
          try {
            await auth.logout();
          } catch {
          } finally {
            navigate("/login", { replace: true });
          }
        }}
      >
        <LogOut size={18} aria-hidden="true" />
        Se déconnecter
      </button>
    </div>
  );
}
