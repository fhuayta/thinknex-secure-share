import { ChainedEvent } from '../domain/hash-chain';

/** Mapea una fila de audit_events al formato del dominio. */
export function rowToEvent(r: any): ChainedEvent {
  return {
    id: Number(r.id),
    eventType: r.event_type,
    occurredAt: new Date(r.occurred_at),
    actorType: r.actor_type,
    actorId: r.actor_id,
    shareId: r.share_id,
    documentId: r.document_id,
    channel: r.channel,
    ip: r.ip,
    userAgent: r.user_agent,
    details: r.details ?? {},
    prevHash: r.prev_hash,
    hash: r.hash,
  };
}
