import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { portraits } from '../../features/hero-hall/appearance.js';
import { Sigil } from '../../features/main-menu/GameArt.jsx';
import { abilityModifier, formatModifier, proficiencyBonus } from '../../lib/dnd.js';
import { vitality } from '../../lib/sheetView.js';
import StatTooltip from '../StatTooltip.jsx';

const STATE_LABEL = { herido: 'Herido', caido: 'A 0 PG' };

function HeroArt({ char }) {
  const sources = portraits(char);
  const [failed, setFailed] = useState(0);
  // Al cambiar de retrato o de clase se vuelve a probar desde el primero.
  useEffect(() => setFailed(0), [char.avatar_path, char.class_index, char.race_index]);
  return (
    <div className="sheet-art" aria-hidden="true">
      {sources[failed]
        ? <img key={sources[failed]} src={sources[failed]} alt="" onError={() => setFailed(failed + 1)} />
        : <Sigil name="hero" size={96} />}
    </div>
  );
}

function Health({ char, readOnly, patch }) {
  const { percent, tempPercent, state } = vitality(char);
  const setCurrent = (value) => patch({ hp_current: value });
  return (
    <div className={`sheet-health is-${state}`}>
      <div className="sheet-health-head">
        <StatTooltip stat="hp">Puntos de golpe</StatTooltip>
        {STATE_LABEL[state] && <span className="sheet-health-state">{STATE_LABEL[state]}</span>}
      </div>
      <div className="sheet-health-row">
        <button type="button" onClick={() => setCurrent(Math.max(0, char.hp_current - 1))}
          disabled={readOnly || char.hp_current <= 0} aria-label="Restar HP">−</button>
        <div className="sheet-health-value">
          <input type="number" min="0" value={char.hp_current} disabled={readOnly} aria-label="Puntos de golpe actuales"
            onChange={(event) => setCurrent(Math.max(0, parseInt(event.target.value, 10) || 0))} />
          <span>/ {char.hp_max}</span>
        </div>
        <button type="button" onClick={() => setCurrent(Math.min(char.hp_max, char.hp_current + 1))}
          disabled={readOnly || char.hp_current >= char.hp_max} aria-label="Sumar HP">+</button>
      </div>
      <div className="sheet-bar" aria-hidden="true">
        <i className="sheet-bar-ghost" style={{ width: `${percent}%` }} />
        <i className="sheet-bar-fill" style={{ width: `${percent}%` }} />
        {tempPercent > 0 && <i className="sheet-bar-temp" style={{ width: `${tempPercent}%` }} />}
      </div>
      <label className="sheet-temp">
        <StatTooltip stat="hp-temp" focusable={false}>PG temporales</StatTooltip>
        <input type="number" min="0" max="999" value={char.hp_temp} disabled={readOnly}
          onChange={(event) => patch({ hp_temp: Math.max(0, Math.min(999, parseInt(event.target.value, 10) || 0)) })} />
      </label>
    </div>
  );
}

/** Panel del héroe: quién es y cómo está. Los datos de base se editan en Historia. */
export default function HeroPanel({ char, title, armorClass, campaign, readOnly, patch, canLevelUp, onLevelUp, onEdit }) {
  const vitals = [
    { stat: 'ca', label: 'CA', value: armorClass },
    { stat: 'iniciativa', label: 'Iniciativa', value: formatModifier(abilityModifier(char.abilities.dex)) },
    { stat: 'velocidad', label: 'Velocidad', value: char.speed, unit: 'pies' },
    { stat: 'competencia', label: 'Compet.', value: formatModifier(proficiencyBonus(char.level)) },
  ];
  return (
    <section className="sheet-hero" aria-label="Estado del personaje">
      <HeroArt char={char} />
      <div className="sheet-level">
        <span>Nivel</span>
        <b>{char.level}</b>
      </div>
      {!readOnly && <button type="button" className="sheet-edit" onClick={onEdit}>Editar datos</button>}
      <div className="sheet-hero-body">
        <p className="sheet-rank">{title}</p>
        <h1>{char.name || 'Sin nombre'}</h1>
        {campaign && (
          <Link to={`/campanas/${campaign.id}`} className="sheet-campaign">
            <Sigil name="map" size={16} /> {campaign.name}
          </Link>
        )}
        {canLevelUp && (
          <button type="button" className="sheet-levelup" onClick={onLevelUp}>Subir de nivel</button>
        )}
        <Health char={char} readOnly={readOnly} patch={patch} />
        <dl className="sheet-vitals">
          {vitals.map(({ stat, label, value, unit }) => (
            <StatTooltip key={stat} stat={stat} as="div">
              <dt>{label}</dt>
              <dd>{value}{unit && <small> {unit}</small>}</dd>
            </StatTooltip>
          ))}
        </dl>
      </div>
    </section>
  );
}
