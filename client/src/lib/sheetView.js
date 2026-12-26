// Presentación de la ficha: traduce los datos del personaje a secciones, iconos
// y ranuras. No decide reglas. Lo que aquí se calcula solo sirve para pintar.
import { isTwoHanded, SLOT_LABELS } from './equipment.js';

export const SHEET_TABS = [
  { id: 'combate', label: 'Combate', icon: 'melee' },
  { id: 'habilidades', label: 'Habilidades', icon: 'buscar' },
  { id: 'equipo', label: 'Equipo', icon: 'inventario' },
  { id: 'conjuros', label: 'Conjuros', icon: 'conjuros' },
  { id: 'historia', label: 'Historia', icon: 'notas' },
];

/** Sección pedida en la URL, o Combate si no existe. */
export function resolveSheetTab(value) {
  return SHEET_TABS.some((tab) => tab.id === value) ? value : SHEET_TABS[0].id;
}

/** Destino de las teclas de una barra de pestañas; null si la tecla no la mueve. */
export function sheetTabForKey(current, key) {
  const last = SHEET_TABS.length - 1;
  const index = SHEET_TABS.findIndex((tab) => tab.id === current);
  const next = {
    ArrowRight: index === last ? 0 : index + 1,
    ArrowLeft: index <= 0 ? last : index - 1,
    Home: 0,
    End: last,
  }[key];
  return next === undefined ? null : SHEET_TABS[next].id;
}

/** Relleno de la barra de vida. Los PG temporales van como capa aparte. */
export function vitality({ hp_current: current = 0, hp_max: max = 0, hp_temp: temp = 0 }) {
  if (!(max > 0)) return { percent: 0, tempPercent: 0, state: 'sano' };
  const share = (value) => Math.max(0, Math.min(100, (value / max) * 100));
  const percent = share(current);
  const state = current <= 0 ? 'caido' : percent < 50 ? 'herido' : 'sano';
  return { percent, tempPercent: share(temp), state };
}

export function itemIcon(item) {
  if (item.armor) return item.armor.category === 'Shield' ? 'esquivar' : 'armadura';
  if (item.weapon) return item.weapon.weaponRange === 'Ranged' ? 'distancia' : 'melee';
  if (/potion|poci[oó]n|elixir|vial/i.test(`${item.srdIndex ?? ''} ${item.name ?? ''}`)) return 'vial';
  return 'inventario';
}

/** Acabado del marco, leído de las propiedades reales del arma. */
export function itemFinish(item) {
  if (item.weapon?.magical) return 'magica';
  if (item.weapon?.adamantine) return 'adamantina';
  if (item.weapon?.silvered) return 'plateada';
  return null;
}

/**
 * Las cuatro ranuras con lo que llevan. `takenBy` es el objeto que ocupa esa
 * mano desde otra ranura (arma a dos manos, o escudo y arma secundaria).
 */
export function equipmentSlots(inventory = []) {
  const held = (slot) => inventory.find((item) => item.slot === slot) ?? null;
  const main = held('mano-principal');
  const both = main && isTwoHanded(main.weapon) ? main : null;
  return Object.entries(SLOT_LABELS).map(([slot, label]) => {
    const item = held(slot);
    let takenBy = null;
    if (!item && slot === 'mano-secundaria') takenBy = both ?? held('escudo');
    if (!item && slot === 'escudo') takenBy = both ?? held('mano-secundaria');
    return { slot, label, item, takenBy };
  });
}

export function backpack(inventory = []) {
  return inventory.filter((item) => !item.slot);
}
