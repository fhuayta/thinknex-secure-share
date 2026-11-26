import { Injectable } from '@nestjs/common';
import { DatabaseService, Queryable } from '../db/database.service';
import { ChainVerification, computeEventHash, GENESIS_HASH, verifyChain } from '../domain/hash-chain';
import { AuditEventType, User } from '../domain/types';
import { canReadAllAudit } from '../domain/share-policy';
import { rowToEvent } from './audit.repository';

export interface NewAuditEvent {
  eventType: AuditEventType;
  actorType: 'USER' | 'RECIPIENT' | 'SYSTEM';
  actorId?: string | null;
  shareId?: string | null;
  documentId?: string | null;
  channel?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  details?: Record<string, unknown>;
  occurredAt?: Date; // solo para el seed histórico
}

export interface AuditFilter {
  documentIds?: string[];
  userIds?: string[];
  eventTypes?: string[];
  channel?: string;
  shareId?: string;
  from?: Date;
  to?: Date;
  limit?: number;
}

// Clave fija del advisory lock que serializa las escrituras de la cadena.
const AUDIT_CHAIN_LOCK = 774411;

/**
 * Agrega un evento a la cadena. Debe llamarse dentro de una transacción (client):
 * el advisory lock garantiza que dos escrituras concurrentes no tomen el mismo prev_hash.
 */
export async function appendAuditEvent(client: Queryable, e: NewAuditEvent): Promise<{ id: number; hash: string }> {
  await client.query('SELECT pg_advisory_xact_lock($1)', [AUDIT_CHAIN_LOCK]);
  const last = await client.query('SELECT hash FROM audit_events ORDER BY id DESC LIMIT 1');
  const prevHash: string = last.rows[0]?.hash ?? GENESIS_HASH;
  const idRes = await client.query(`SELECT nextval('audit_events_id_seq') AS id`);
  const id = Number(idRes.rows[0].id);
  // Precisión de milisegundos para que el ISO recalculado desde la BD sea idéntico.
  const occurredAt = new Date(Math.floor((e.occurredAt ?? new Date()).getTime()));
  const fields = {
    id,
    eventType: e.eventType,
    occurredAt,
    actorType: e.actorType,
    actorId: e.actorId ?? null,
    shareId: e.shareId ?? null,
    documentId: e.documentId ?? null,
    channel: e.channel ?? null,
    ip: e.ip ?? null,
    userAgent: e.userAgent ?? null,
    details: e.details ?? {},
    prevHash,
  };
  const hash = computeEventHash(fields);
  await client.query(
    `INSERT INTO audit_events (id, event_type, occurred_at, actor_type, actor_id, share_id, document_id,
       channel, ip, user_agent, details, prev_hash, hash)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [id, fields.eventType, occurredAt.toISOString(), fields.actorType, fields.actorId, fields.shareId,
      fields.documentId, fields.channel, fields.ip, fields.userAgent, JSON.stringify(fields.details), prevHash, hash],
  );
  return { id, hash };
}

@Injectable()
export class AuditService {
  constructor(private readonly db: DatabaseService) {}

  async append(client: Queryable, e: NewAuditEvent): Promise<{ id: number; hash: string }> {
    return appendAuditEvent(client, e);
  }

  /** Atajo cuando no hay una transacción de negocio en curso (p. ej. ACCESS_DENIED). */
  async appendStandalone(e: NewAuditEvent): Promise<{ id: number; hash: string }> {
    return this.db.tx((c) => this.append(c, e));
  }

  /**
   * Consulta filtrada por permisos:
   * ADMIN/AUDITOR ven todo; MEMBER ve sus propias acciones y los eventos de documentos de los que es dueño.
   */
  async find(user: User, f: AuditFilter) {
    const where: string[] = [];
    const params: unknown[] = [];
    const p = (v: unknown) => { params.push(v); return `$${params.length}`; };

    if (!canReadAllAudit(user)) {
      where.push(`(e.actor_id = ${p(user.id)} OR d.owner_id = ${p(user.id)})`);
    }
    if (f.documentIds?.length) where.push(`e.document_id = ANY(${p(f.documentIds)})`);
    if (f.userIds?.length) where.push(`e.actor_id = ANY(${p(f.userIds)})`);
    if (f.eventTypes?.length) where.push(`e.event_type = ANY(${p(f.eventTypes)})`);
    if (f.channel) where.push(`e.channel = ${p(f.channel)}`);
    if (f.shareId) where.push(`e.share_id = ${p(f.shareId)}`);
    if (f.from) where.push(`e.occurred_at >= ${p(f.from.toISOString())}`);
    if (f.to) where.push(`e.occurred_at < ${p(f.to.toISOString())}`);
    const limit = Math.min(Math.max(f.limit ?? 50, 1), 500);

    const rows = await this.db.query(
      `SELECT e.id, e.event_type, e.occurred_at, e.actor_type, e.actor_id, u.name AS actor_name,
              e.share_id, e.document_id, d.title AS document_title, e.channel, e.ip, e.details, e.hash
         FROM audit_events e
         LEFT JOIN documents d ON d.id = e.document_id
         LEFT JOIN users u ON u.id = e.actor_id
        ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
        ORDER BY e.id DESC
        LIMIT ${limit}`,
      params,
    );
    return rows.map((r) => ({
      id: Number(r.id),
      eventType: r.event_type,
      occurredAt: new Date(r.occurred_at).toISOString(),
      actorType: r.actor_type,
      actorId: r.actor_id,
      actorName: r.actor_name,
      shareId: r.share_id,
      documentId: r.document_id,
      documentTitle: r.document_title,
      channel: r.channel,
      ip: r.ip,
      details: r.details,
      hash: r.hash,
    }));
  }

  /** Recalcula toda la cadena desde el génesis. */
  async verify(): Promise<ChainVerification> {
    const rows = await this.db.query('SELECT * FROM audit_events ORDER BY id ASC');
    return verifyChain(rows.map(rowToEvent));
  }
}
