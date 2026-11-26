import { readFileSync } from 'fs';
import { join } from 'path';
import { Pool } from 'pg';
import { appendAuditEvent } from '../audit/audit.service';
import { generateShareToken, hashShareToken } from '../domain/token';

const DB_DIR = join(__dirname, '..', '..', 'db');
const HOUR = 3600_000;
const DAY = 24 * HOUR;

/**
 * Crea el esquema (idempotente), carga datos ficticios y, si la auditoría está vacía,
 * genera un pequeño historial (backdated) para que el asistente P3 tenga datos que consultar.
 */
export async function setupDatabase(pool: Pool, opts: { reset?: boolean; secret: string; log?: (m: string) => void }) {
  const log = opts.log ?? (() => undefined);
  if (opts.reset) {
    await pool.query('DROP TABLE IF EXISTS audit_events, channel_outbox, shares, documents, users CASCADE');
    await pool.query('DROP SEQUENCE IF EXISTS audit_events_id_seq');
    log('Esquema eliminado (reset)');
  }
  await pool.query(readFileSync(join(DB_DIR, 'schema.sql'), 'utf8'));
  await pool.query(readFileSync(join(DB_DIR, 'seed.sql'), 'utf8'));
  log('Esquema y datos ficticios listos');

  const { rows } = await pool.query('SELECT count(*)::int AS n FROM audit_events');
  if (rows[0].n > 0) return;
  await seedHistory(pool, opts.secret);
  log('Historial de auditoría de ejemplo generado');
}

async function seedHistory(pool: Pool, secret: string) {
  const client = await pool.connect();
  const now = Date.now();
  const share = async (docId: string, by: string, recipient: string, channel: string, purpose: string, createdAgo: number, ttlH: number, max: number) => {
    const created = new Date(now - createdAgo);
    const r = await client.query(
      `INSERT INTO shares (document_id, shared_by, recipient, channel, purpose, token_hash, expires_at, max_access, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [docId, by, recipient, channel, purpose, hashShareToken(secret, generateShareToken()),
        new Date(created.getTime() + ttlH * HOUR).toISOString(), max, created.toISOString()],
    );
    const id: string = r.rows[0].id;
    await appendAuditEvent(client, { eventType: 'SHARE_CREATED', actorType: 'USER', actorId: by, shareId: id, documentId: docId,
      channel, occurredAt: created, ip: '10.0.0.15', details: { recipient, purpose, maxAccess: max, historical: true } });
    await appendAuditEvent(client, { eventType: 'SHARE_SENT', actorType: 'SYSTEM', actorId: by, shareId: id, documentId: docId,
      channel, occurredAt: new Date(created.getTime() + 1000), details: { status: 'SIMULATED_SENT', simulated: true, historical: true } });
    return { id, created, docId, channel, recipient };
  };
  const accessed = async (s: { id: string; created: Date; docId: string; channel: string; recipient: string }, after: number, n: number) => {
    await client.query('UPDATE shares SET access_count = access_count + 1 WHERE id = $1', [s.id]);
    await appendAuditEvent(client, { eventType: 'SHARE_ACCESSED', actorType: 'RECIPIENT', shareId: s.id, documentId: s.docId,
      channel: s.channel, occurredAt: new Date(s.created.getTime() + after), ip: '181.0.0.23',
      details: { recipient: s.recipient, accessNumber: n, historical: true } });
  };
  try {
    await client.query('BEGIN');
    const s1 = await share('doc_contrato_acme', 'usr_ana', 'legal@acme-ficticia.test', 'EMAIL', 'Revisión de cláusulas antes de la firma', 9 * DAY, 24, 3);
    await accessed(s1, 2 * HOUR, 1);
    const s2 = await share('doc_propuesta_globex', 'usr_bruno', '+56911111111', 'WHATSAPP', 'Envío de propuesta al gerente de Globex', 8 * DAY, 72, 5);
    await accessed(s2, 30 * 60_000, 1);
    await accessed(s2, 26 * HOUR, 2);
    const s3 = await share('doc_ventas_q3', 'usr_bruno', 'directorio@holding-ficticio.test', 'EMAIL', 'Presentación de resultados al directorio', 3 * DAY, 24, 3);
    await client.query('UPDATE shares SET revoked_at = $2, revoked_by = $3, revoke_reason = $4 WHERE id = $1',
      [s3.id, new Date(s3.created.getTime() + HOUR).toISOString(), 'usr_bruno', 'Se adjuntó una versión preliminar']);
    await appendAuditEvent(client, { eventType: 'SHARE_REVOKED', actorType: 'USER', actorId: 'usr_bruno', shareId: s3.id,
      documentId: s3.docId, channel: 'EMAIL', occurredAt: new Date(s3.created.getTime() + HOUR),
      details: { reason: 'Se adjuntó una versión preliminar', historical: true } });
    await appendAuditEvent(client, { eventType: 'ACCESS_DENIED', actorType: 'RECIPIENT', shareId: s3.id, documentId: s3.docId,
      channel: 'EMAIL', occurredAt: new Date(s3.created.getTime() + 5 * HOUR), ip: '190.0.0.77',
      details: { reason: 'REVOKED', recipient: s3.recipient, historical: true } });
    const s4 = await share('doc_onboarding', 'usr_carla', 'Equipo nuevo ingreso (canal interno)', 'LINK', 'Onboarding de la cohorte de noviembre', 1 * DAY, 72, 10);
    await accessed(s4, 3 * HOUR, 1);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}
