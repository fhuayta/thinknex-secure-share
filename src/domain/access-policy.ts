import { ShareState } from './types';

export type DenyReason = 'TOKEN_INVALID' | 'REVOKED' | 'EXPIRED' | 'MAX_ACCESS_REACHED';
export type AccessDecision = { allowed: true } | { allowed: false; reason: DenyReason };

/**
 * Decide si un link puede abrirse. Función pura (fácil de testear).
 * El orden importa: revocado > expirado > agotado, para que el motivo registrado sea el más relevante.
 */
export function evaluateAccess(share: ShareState | null, now: Date): AccessDecision {
  if (!share) return { allowed: false, reason: 'TOKEN_INVALID' };
  if (share.revokedAt) return { allowed: false, reason: 'REVOKED' };
  if (share.expiresAt.getTime() <= now.getTime()) return { allowed: false, reason: 'EXPIRED' };
  if (share.accessCount >= share.maxAccess) return { allowed: false, reason: 'MAX_ACCESS_REACHED' };
  return { allowed: true };
}
