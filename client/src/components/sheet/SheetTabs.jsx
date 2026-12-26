import { HudIcon } from '../../features/tactical-map/icons/HudIcon.jsx';
import { play } from '../../lib/sfx/index.js';
import { SHEET_TABS, sheetTabForKey } from '../../lib/sheetView.js';

export function SheetTabs({ active, onChange }) {
  function move(event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    // La URL va un instante por detrás: con teclas seguidas manda la que tiene el foco.
    const focused = event.target.closest('[role=tab]')?.id.replace('ficha-tab-', '');
    const next = sheetTabForKey(focused ?? active, event.key);
    if (!next) return;
    event.preventDefault();
    onChange(next);
    document.getElementById(`ficha-tab-${next}`)?.focus();
  }
  return (
    <div className="sheet-tabs" role="tablist" aria-label="Secciones de la ficha" onKeyDown={move}>
      {SHEET_TABS.map(({ id, label, icon }) => (
        <button key={id} type="button" role="tab" id={`ficha-tab-${id}`} aria-controls={`ficha-panel-${id}`}
          aria-selected={active === id} tabIndex={active === id ? 0 : -1}
          onClick={() => { onChange(id); play('ui.click'); }}>
          <HudIcon name={icon} />
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}

// Los paneles inactivos siguen montados para no perder lo que se esté
// escribiendo ni las opciones de un arma al cambiar de pestaña.
export function SheetPanel({ id, active, children }) {
  return (
    <div role="tabpanel" id={`ficha-panel-${id}`} aria-labelledby={`ficha-tab-${id}`} hidden={active !== id}
      className="sheet-panel">
      {children}
    </div>
  );
}
