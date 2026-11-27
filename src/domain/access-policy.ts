import { ShareState } from './types';

export type DenyReason = 'TOKEN_INVALID' | 'REVOKED' | 'EXPIRED' | 'MAX_ACCESS_REACHED';
export type AccessDecision = { allowed: true } | { allowed: false; reason: DenyReason };

/**
 * Decide si un link puede abrirse.
 * Orden: revocado > expirado > agotado (el motivo auditado es el más específico).
 */
export function evaluateAccess(share: ShareState | null, now: Date): AccessDecision {
  if (!share) return { allowed: false, reason: 'TOKEN_INVALID' };
  if (share.revokedAt) return { allowed: false, reason: 'REVOKED' };
  if (share.expiresAt.getTime() <= now.getTime()) return { allowed: false, reason: 'EXPIRED' };
  if (share.accessCount >= share.maxAccess) return { allowed: false, reason: 'MAX_ACCESS_REACHED' };
  return { allowed: true };
}
