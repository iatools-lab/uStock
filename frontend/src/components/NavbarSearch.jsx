import { Search, X } from "lucide-react";
import "../styles/navbar-search.css";
export default function NavbarSearch({
  value = "",
  onChange,
  label = "Rechercher",
  placeholder = "Kit, produit ou personne",
  onSubmit,
}) {
  return (
    <form
      className="navbar-search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit?.();
      }}
    >
      <Search
        className="navbar-search__icon"
        size={17}
        strokeWidth={1.8}
        aria-hidden="true"
      />
      <input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        maxLength={200}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button
          type="button"
          className="navbar-search__clear"
          aria-label="Effacer la recherche"
          onClick={(e) => {
            onChange("");
            e.currentTarget.closest("form").querySelector("input").focus();
          }}
        >
          <X size={14} />
        </button>
      )}
    </form>
  );
}
