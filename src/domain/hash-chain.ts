import { createHash } from 'crypto';

export const GENESIS_HASH = '0'.repeat(64);

/** Campos de un evento que entran al hash (todo salvo el propio hash). */
export interface ChainedEventFields {
  id: number;
  eventType: string;
  occurredAt: Date;
  actorType: string;
  actorId: string | null;
  shareId: string | null;
  documentId: string | null;
  channel: string | null;
  ip: string | null;
  userAgent: string | null;
  details: Record<string, unknown>;
  prevHash: string;
}

export interface ChainedEvent extends ChainedEventFields {
  hash: string;
}

/** JSON canónico: claves ordenadas recursivamente (JSONB de Postgres reordena claves). */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
}

export function computeEventHash(e: ChainedEventFields): string {
  const payload = canonicalJson({
    id: e.id,
    eventType: e.eventType,
    occurredAt: e.occurredAt.toISOString(),
    actorType: e.actorType,
    actorId: e.actorId,
    shareId: e.shareId,
    documentId: e.documentId,
    channel: e.channel,
    ip: e.ip,
    userAgent: e.userAgent,
    details: e.details,
    prevHash: e.prevHash,
  });
  return createHash('sha256').update(payload, 'utf8').digest('hex');
}

export interface ChainVerification {
  valid: boolean;
  checkedEvents: number;
  firstInvalidEventId: number | null;
  problem: string | null;
  lastHash: string;
}

/**
 * Recorre la cadena en orden de id. Detecta:
 *  - contenido alterado (el hash recalculado no coincide),
 *  - eventos borrados o insertados (prev_hash no apunta al hash anterior).
 */
export function verifyChain(events: ChainedEvent[]): ChainVerification {
  let expectedPrev = GENESIS_HASH;
  for (const e of events) {
    if (e.prevHash !== expectedPrev) {
      return { valid: false, checkedEvents: events.length, firstInvalidEventId: e.id,
        problem: 'prev_hash no coincide con el hash del evento anterior (evento borrado, insertado o reordenado)', lastHash: expectedPrev };
    }
    const recomputed = computeEventHash(e);
    if (recomputed !== e.hash) {
      return { valid: false, checkedEvents: events.length, firstInvalidEventId: e.id,
        problem: 'el contenido del evento fue modificado (hash recalculado distinto)', lastHash: expectedPrev };
    }
    expectedPrev = e.hash;
  }
  return { valid: true, checkedEvents: events.length, firstInvalidEventId: null, problem: null, lastHash: expectedPrev };
}
