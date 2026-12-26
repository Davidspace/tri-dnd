import { ABILITIES, PRIMARY_ABILITY, abilityModifier, formatModifier } from '../../lib/dnd.js';
import StatTooltip from '../StatTooltip.jsx';

/** Seis medallones: el modificador manda y tira la prueba; debajo, la puntuación. */
export default function AbilityRow({ char, readOnly, base, racial, improvements, onRoll, onChange }) {
  const primary = PRIMARY_ABILITY[char.class_index];
  return (
    <section className="sheet-abilities" aria-label="Características">
      {ABILITIES.map(({ key, name, short }) => {
        const score = char.abilities[key];
        const modifier = abilityModifier(score);
        const race = racial[key] ?? 0;
        const gained = improvements[key] ?? 0;
        return (
          <div key={key} className={`sheet-ability${primary === key ? ' is-primary' : ''}`}>
            <StatTooltip stat={key} className="sheet-ability-name">{short}</StatTooltip>
            <button type="button" className="sheet-medal" onClick={() => onRoll(name, modifier, key)}
              aria-label={`Tirar prueba de ${name} (${formatModifier(modifier)})`} title={`Tirar prueba de ${name}`}>
              <span>{formatModifier(modifier)}</span>
            </button>
            <input type="number" min={1} max={30} value={score} disabled={readOnly} aria-label={`Puntuación de ${name}`}
              onChange={(event) => onChange(key, parseInt(event.target.value, 10) || 10)} />
            {base && (race !== 0 || gained > 0) && (
              <p>
                {base[key]} base
                {race !== 0 && ` ${race > 0 ? '+' : '−'} ${Math.abs(race)} raza`}
                {gained > 0 && ` + ${gained} mejora`}
              </p>
            )}
          </div>
        );
      })}
    </section>
  );
}
