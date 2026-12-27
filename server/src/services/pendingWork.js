// Lo que queda a medias si el servidor se reinicia: tiradas que esperan a su
// jugador, impactos sin daño y conjuros a la espera de salvaciones. Las
// promesas viven en memoria; aquí queda escrito lo justo para terminarlas o
// cancelarlas al arrancar (ver recoverPendingWork en sockets.js).
import { db } from '../db.js';

export function openWork(campaignId, kind, data) {
  return Number(db.prepare('INSERT INTO pending_work (campaign_id, kind, data) VALUES (?, ?, ?)')
    .run(campaignId, kind, JSON.stringify(data)).lastInsertRowid);
}

export function updateWork(id, data) {
  db.prepare('UPDATE pending_work SET data = ? WHERE id = ?').run(JSON.stringify(data), id);
}

export function closeWork(id) {
  return db.prepare('DELETE FROM pending_work WHERE id = ?').run(id).changes > 0;
}

export function listWork(kind) {
  return db.prepare('SELECT * FROM pending_work WHERE kind = ? ORDER BY id').all(kind)
    .map((row) => ({ id: row.id, campaignId: row.campaign_id, ...JSON.parse(row.data) }));
}

/** Saca todo lo de un tipo: se borra antes de atenderlo para no repetirlo. */
export function takeWork(kind) {
  return db.transaction(() => {
    const rows = listWork(kind);
    db.prepare('DELETE FROM pending_work WHERE kind = ?').run(kind);
    return rows;
  })();
}
