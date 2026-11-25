import "../styles/status-tabs.css";

export default function StatusTabs({ label, options, value, onChange }) {
  return <div className="status-tabs" role="tablist" aria-label={label}>
    {options.map(([id, text]) => <button key={id} type="button" role="tab" aria-selected={value === id} tabIndex={value === id ? 0 : -1} onClick={() => onChange(id)} onKeyDown={(event) => {
      const index = options.findIndex(([key]) => key === id);
      const next = event.key === "Home" ? 0 : event.key === "End" ? options.length - 1 : event.key === "ArrowRight" ? (index + 1) % options.length : event.key === "ArrowLeft" ? (index - 1 + options.length) % options.length : null;
      if (next === null) return;
      event.preventDefault();
      onChange(options[next][0]);
      event.currentTarget.parentElement.children[next].focus();
    }}>{text}</button>)}
  </div>;
}
