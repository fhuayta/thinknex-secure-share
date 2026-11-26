import { Channel, DocumentMeta, User } from './types';

export type PolicyResult = { ok: true } | { ok: false; reason: string };

/**
 * Quién puede compartir qué:
 *  - AUDITOR: nunca comparte (solo lee auditoría).
 *  - CONFIDENTIAL: solo el dueño del documento o un ADMIN.
 *  - INTERNAL: dueño, ADMIN o miembros de la misma área.
 *  - PUBLIC: cualquier usuario activo (no auditor).
 */
export function canShare(user: User, doc: DocumentMeta): PolicyResult {
  if (user.role === 'AUDITOR') return { ok: false, reason: 'El rol AUDITOR no puede compartir documentos' };
  const isOwner = doc.ownerId === user.id;
  const isAdmin = user.role === 'ADMIN';
  switch (doc.classification) {
    case 'CONFIDENTIAL':
      return isOwner || isAdmin
        ? { ok: true }
        : { ok: false, reason: 'Documento CONFIDENTIAL: solo el dueño o un ADMIN pueden compartirlo' };
    case 'INTERNAL':
      return isOwner || isAdmin || user.area === doc.area
        ? { ok: true }
        : { ok: false, reason: 'Documento INTERNAL: solo usuarios del área, el dueño o un ADMIN' };
    case 'PUBLIC':
      return { ok: true };
  }
}

/** Reglas extra por clasificación sobre el canal elegido. */
export function canUseChannel(doc: DocumentMeta, channel: Channel): PolicyResult {
  // Un link "suelto" (LINK) no tiene destinatario verificable: no se permite para confidenciales.
  if (doc.classification === 'CONFIDENTIAL' && channel === 'LINK') {
    return { ok: false, reason: 'Documento CONFIDENTIAL: debe enviarse a un destinatario concreto (EMAIL o WHATSAPP), no como LINK suelto' };
  }
  return { ok: true };
}

export function canRevoke(user: User, share: { sharedBy: string }, doc: DocumentMeta): boolean {
  return user.role === 'ADMIN' || share.sharedBy === user.id || doc.ownerId === user.id;
}

export interface TtlLimits {
  defaultTtlHours: number;
  maxTtlHours: number;
  confidentialMaxTtlHours: number;
}

/** Expiración efectiva: se recorta al máximo permitido por clasificación (nunca se rechaza por pedir de más). */
export function resolveTtlHours(doc: DocumentMeta, requested: number | undefined, limits: TtlLimits): number {
  const cap = doc.classification === 'CONFIDENTIAL' ? limits.confidentialMaxTtlHours : limits.maxTtlHours;
  const wanted = requested ?? limits.defaultTtlHours;
  return Math.min(wanted, cap);
}

export function canReadAllAudit(user: User): boolean {
  return user.role === 'ADMIN' || user.role === 'AUDITOR';
}
