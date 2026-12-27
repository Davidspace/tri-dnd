import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useRoom } from '../../store/socket.js';
import LevelChanges from './LevelChanges.jsx';
import './level-up.css';

/**
 * Nivel del grupo: el hito, quién queda por subir y, para el DM, conceder y
 * decidir correcciones. Nunca enseña lo que alguien está eligiendo.
 */
export default function GroupLevel({ campaignId, isDm, onGranted }) {
  const version = useRoom((s) => s.grantedLevelVersion);
  const [data, setData] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => api(`/campaigns/${campaignId}/nivel`).then(setData).catch((cause) => setError(cause.message)), [campaignId]);
  useEffect(() => { load(); }, [load, version]);

  async function act(task) {
    setBusy(true);
    setError('');
    try {
      await task();
      await load();
    } catch (cause) {
      setError(cause.message || 'No se pudo completar.');
    } finally {
      setBusy(false);
    }
  }
  const grant = (event) => {
    event.preventDefault();
    act(async () => {
      const { grantedLevel } = await api(`/campaigns/${campaignId}/nivel`, { method: 'POST', body: { level: data.grantedLevel + 1, reason } });
      setReason('');
      onGranted?.(grantedLevel);
    });
  };
  const decide = ({ characterId, id }, approve) => act(() => api(`/characters/${characterId}/correcciones/${id}/resolver`, { method: 'POST', body: { approve } }));

  if (!data) return error ? <p role="alert" className="level-error">{error}</p> : null;
  const ready = data.members.filter(({ pending }) => !pending).length;
  return (
    <section className="group-level" aria-label="Nivel del grupo">
      <header>
        <h3>Nivel del grupo <strong>{data.grantedLevel}</strong></h3>
        {data.members.length > 0 && <p>{ready === data.members.length ? 'Todos al día' : `${ready} de ${data.members.length} al día`}</p>}
      </header>
      {data.milestones[0]?.reason && <p className="level-reason">{data.milestones[0].reason}</p>}
      <ul>
        {data.members.map(({ id, name, level, pending }) => (
          <li key={id} data-pending={pending > 0 || undefined}>
            <span>{name}</span>
            <span>nivel {level}{pending > 0 && ` · le ${pending === 1 ? 'queda 1' : `quedan ${pending}`}`}</span>
          </li>
        ))}
      </ul>
      {isDm && data.grantedLevel < 20 && (
        <form onSubmit={grant}>
          <label className="level-field">Motivo del hito
            <input value={reason} maxLength={160} onChange={(event) => setReason(event.target.value)} placeholder="Por ejemplo: rescataron al herrero" />
          </label>
          <button type="submit" className="is-primary" disabled={busy}>Conceder nivel {data.grantedLevel + 1}</button>
        </form>
      )}
      {error && <p role="alert" className="level-error">{error}</p>}
      {data.corrections.map((item) => (
        <article key={item.id} className="level-notice">
          <h4>{item.characterName} pide corregir su nivel {item.toLevel}</h4>
          <p>{item.reason}</p>
          {item.problem ? <p className="level-error">{item.problem}</p> : <LevelChanges changes={item.impact} />}
          <div className="level-footer">
            <button type="button" disabled={busy} onClick={() => decide(item, false)}>Rechazar</button>
            <button type="button" className="is-primary" disabled={busy || Boolean(item.problem)} onClick={() => decide(item, true)}>Aprobar</button>
          </div>
        </article>
      ))}
    </section>
  );
}
