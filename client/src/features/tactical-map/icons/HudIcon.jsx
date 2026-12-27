import { conditionLabel } from '../domain/conditions.js';

export const glyphs = {
  esquivar: 'M12 3.5 5 6v5.5c0 4.2 2.9 7.6 7 9 4.1-1.4 7-4.8 7-9V6l-7-2.5Z',
  destrabarse: 'M4 12h7m0 0-2.5-2.5M11 12l-2.5 2.5 M20 12h-4 M14 5.5v13',
  correr: 'M13 4.5a1.4 1.4 0 1 0 0-.1Z M9 21l2.5-5-2-2.5.5-4L7 11l-1 3 m10 9.5 3.5-1.5 2.5 2 3 .5 m13.5 13.5 2 2.5 1.5 4',
  ayudar: 'M7 11.5V7.8a1.3 1.3 0 0 1 2.6 0V11 M9.6 10.5V6.3a1.3 1.3 0 0 1 2.6 0v4.2 M12.2 10.6V7.2a1.3 1.3 0 0 1 2.6 0v4.6 M14.8 11.6V9.4a1.3 1.3 0 0 1 2.6 0v4.1c0 3.6-2.4 6.5-5.8 6.5-2.4 0-3.6-1.1-5-3.3L4.8 14a1.3 1.3 0 0 1 2.2-1.4L7 11.5',
  envenenado: 'M6 17A9 9 0 1 1 18 17v4H6zM9 18v3m6-3v3M7 9l2 2m0-2-2 2m8-2 2 2m0-2-2 2m-4 4 1-2 1 2',
  derribado: 'M4 20h16M12 3v10m-5-5 5 5 5-5M4 16h16',
  agarrado: 'M4 18V8h4v4-8h4v8-9h4v9-6h4v10l-4 6H9zM4 12h6l4 4-4 1',
  aturdido: 'M12 4c-9 0-12 9-6 14s16 1 15-6S9 4 8 11s10 4 6 0',
  cegado: 'M3 3l18 18M2 12Q12-2 22 12Q12 26 2 12ZM9 9a4 4 0 0 0 6 6',
  ensordecido: 'M3 3l18 18M3 9h5l5-5v16l-5-5H3zM17 7q4 4 2 7',
  asustado: 'M3 20V10a9 9 0 0 1 18 0v10l-4-3-5 4-5-4zM7 9v2m10-2v2m-7 4q2-3 4 0',
  hechizado: 'M12 21 4 13C-3 3 9 1 12 7c3-6 15-4 8 6Z',
  paralizado: 'M14 2 4 14h7l-1 8 10-13h-7z',
  petrificado: 'M3 17 6 6l9-4 7 11-5 8H8zM6 6l7 6 2-10m-2 10 4 9m-4-9L3 17',
  apresado: 'M10 14 5 19m9-9 5-5M8 9l-5 5a5 5 0 0 0 7 7l5-5M9 8l5-5a5 5 0 0 1 7 7l-5 5M8 16l8-8',
  invisible: 'M2 12Q12-2 22 12Q12 26 2 12ZM12 9a3 3 0 1 0 .1 0M3 21 21 3',
  inconsciente: 'M3 11h9L3 21h9M13 3h8l-8 9h8',
  estado: 'M12 2 21 12 12 22 3 12zM12 8v5m0 3v.1',
  estable: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
  curar: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
  'segundo-aliento': 'M12 20 4 12C-1 5 8 2 12 8c4-6 13-3 8 4ZM5 12h4l2-3 2 5 2-2h4',
  oleada: 'M13 2 5 13h6l-1 9 9-12h-6zM3 6h4M2 10h3m14 7h3m-5 3h4',
  furia: 'M12 21c-5 0-7-3-7-7 0-3 2-4 2-7 2 1 3 2 3 4 2-2 3-5 2-8 4 2 7 6 7 11 0 4-2 7-7 7ZM9 16l2-2 1 3 2-2',
  ki: 'M12 3a9 9 0 1 0 .1 0M12 3c-5 3-5 7 0 9s5 6 0 9M12 7v.1m0 9.9v.1',
  inspiracion: 'M9 18V5l10-2v13M9 9l10-2M9 18a3 2.5 0 1 1-6 0 3 2.5 0 0 1 6 0Zm10-2a3 2.5 0 1 1-6 0 3 2.5 0 0 1 6 0Z',
  'inspiracion-recibida': 'M12 2 21 7v10l-9 5-9-5V7ZM12 7l5 8H7ZM12 2v5m9 10-4-2M3 17l4-2',
  canalizar: 'M12 8a4 4 0 1 0 .1 0M12 1v4m0 14v4M1 12h4m14 0h4M4 4l3 3m10 10 3 3M20 4l-3 3M7 17l-3 3',
  imposicion: 'M12 9 9.5 6.5C7 4 10 2 12 4.5 14 2 17 4 14.5 6.5ZM3 14h4l3 2h4a1.5 1.5 0 0 1 0 3h-4m4 0 6-3a1.5 1.5 0 0 1 1 3l-7 3H3',
  muerto: 'M6 20V9a6 6 0 0 1 12 0v11M4 21h16M12 7v8M9 10h6',
  hechiceria: 'M12 2l2 6 6 2-6 2-2 6-2-6-6-2 6-2ZM19 15l1 3 3 1-3 1-1 3-1-3-3-1 3-1Z',
  'recuperacion-arcana': 'M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v14M16 12l2-2 2 2m-2-2v5',
  'forma-salvaje': 'M12 12c-4 0-6 3-6 6 0 2 2 3 3 3 2 0 2-1 3-1s1 1 3 1c1 0 3-1 3-3 0-3-2-6-6-6ZM5 10a2 2.5 0 1 0 .1 0M19 10a2 2.5 0 1 0 .1 0M9 4a2 2.5 0 1 0 .1 0M15 4a2 2.5 0 1 0 .1 0',
  concentracion: 'M12 5a7 7 0 1 0 .1 0M12 1v6m0 10v6M1 12h6m10 0h6M12 10l2 2-2 2-2-2z',
  armadura: 'M8 3 3 6l2 5 2-1v11h10V10l2 1 2-5-5-3q-4 4-8 0ZM12 6v15M7 14h10',
  vial: 'M8 3h8m-6 0v6a7 7 0 1 0 4 0V3M6 14q4-2 7 0t5 0M9 6h6',
  area: 'M12 2 15 8 22 9 17 14 19 21 12 17 5 21 7 14 2 9 9 8Z M12 9l3 3-3 3-3-3Z',
  turno: 'M5 3h14m-14 18h14M7 3v3q0 3 5 6-5 3-5 6v3m10-18v3q0 3-5 6 5 3 5 6v3M8 19l4-3 4 3',
  rival: 'M2 3l6 4 4-3 4 3 6-4-3 9-1 6-6 4-6-4-1-6zM5 12l5 2m9-2-5 2m-4 5 2-2 2 2',
  aliado: 'M5 18V9a7 7 0 0 1 14 0v9l-5 3v-8l3-2-5 1-5-1 3 2v8zM12 2v7M5 7l7 2 7-2',
};

export function HudIcon({ name }) {
  const common = {
    className: 'h-[1.15rem] w-[1.15rem]',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.55,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  };
  switch (name) {
    case 'buscar':
      return <svg {...common}><circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 5 5" /><path d="M10.5 7.5v6m-3-3h6" /></svg>;
    case 'conjuros':
      return <svg {...common}><path d="m12 3 1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3Z" /><path d="m18 15.5.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2Z" /></svg>;
    case 'inventario':
      return <svg {...common}><path d="M5 8h14l-1 12H6L5 8Z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></svg>;
    case 'ficha':
      return <svg {...common}><path d="M6 3h9l4 4v14H6V3Z" /><path d="M15 3v4h4" /><path d="M9 12h6m-6 4h4" /></svg>;
    case 'notas':
      return <svg {...common}><path d="M4 20h4L19 9l-4-4L4 16v4Z" /><path d="m13 7 4 4" /></svg>;
    case 'melee':
      return <svg {...common}><path d="M8 13 17 4l5-2-2 5-9 9M5 11l8 8m-4-4-6 6m-1-2 3 3M11 13l6-6" /></svg>;
    case 'distancia':
      return <svg {...common}><path d="M6 3v18" /><path d="M6 4c7 1.5 11 4.5 13 8-2 3.5-6 6.5-13 8" /><path d="M6 12h14" /></svg>;
    case 'desarmado':
      return <svg {...common}><path d="M7 11V7.5a1.5 1.5 0 0 1 3 0V11m0-1V6.5a1.5 1.5 0 0 1 3 0V11m0-1V7.5a1.5 1.5 0 0 1 3 0V13" /><path d="M16 13v-1.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.7L4.6 15a1.6 1.6 0 0 1 2.5-2L9 15" /></svg>;
    default:
      return <svg {...common}><path d={glyphs[name] ?? glyphs.estado} /></svg>;
  }
}



export function ConditionIcon({ name, timer }) {
  const hint = conditionLabel(name) + (timer ? ` · ${timer.remaining} rondas` : '');
  return (
    <span className="tactical-condition" title={hint} aria-label={hint} role="img">
      <HudIcon name={name} />
      {timer && <small>{timer.remaining}</small>}
    </span>
  );
}
