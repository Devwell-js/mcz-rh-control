import { execute, uid } from '../db.js';

export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export async function logAudit(req, action, entity, entityId = '', summary = '') {
  try {
    await execute(
      `INSERT INTO audit_logs (id, user_id, username, action, entity, entity_id, summary, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        uid('log_'),
        req.user?.id || '',
        req.user?.username || 'sistema',
        action,
        entity,
        String(entityId || ''),
        String(summary || ''),
        new Date().toISOString()
      ]
    );
  } catch {
    // audit log must not block main operation
  }
}
