import { groupChanges } from '../../lib/levelUp.js';

/** Antes y después, solo de lo que cambia. */
export default function LevelChanges({ changes, empty = 'No cambia ningún número de tu ficha.' }) {
  const groups = groupChanges(changes);
  if (!groups.length) return <p className="level-hint">{empty}</p>;
  return (
    <div className="level-changes">
      {groups.map((group) => (
        <section key={group.id}>
          <h4>{group.label}</h4>
          <dl>
            {group.changes.map((change) => (
              <div key={change.key}>
                <dt>{change.label}</dt>
                <dd>
                  {change.before != null && <><span className="sr-only">Antes </span><s>{change.before}</s> <span aria-hidden="true">→</span><span className="sr-only">, ahora </span> </>}
                  <strong>{change.after ?? 'Se pierde'}</strong>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
