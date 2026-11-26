import { evaluateAccess } from '../../src/domain/access-policy';

const now = new Date('2026-11-26T12:00:00Z');
const base = { id: 's1', expiresAt: new Date('2026-11-27T12:00:00Z'), maxAccess: 3, accessCount: 0, revokedAt: null };

describe('Validación de acceso por link', () => {
  it('permite un link vigente, no revocado y con accesos disponibles', () => {
    expect(evaluateAccess(base, now)).toEqual({ allowed: true });
  });
  it('token inexistente → TOKEN_INVALID', () => {
    expect(evaluateAccess(null, now)).toEqual({ allowed: false, reason: 'TOKEN_INVALID' });
  });
  it('expiración: vence exactamente en expires_at', () => {
    expect(evaluateAccess({ ...base, expiresAt: now }, now)).toEqual({ allowed: false, reason: 'EXPIRED' });
    expect(evaluateAccess({ ...base, expiresAt: new Date(now.getTime() + 1) }, now).allowed).toBe(true);
  });
  it('revocación tiene prioridad sobre expiración', () => {
    expect(evaluateAccess({ ...base, revokedAt: now, expiresAt: new Date(0) }, now)).toEqual({ allowed: false, reason: 'REVOKED' });
  });
  it('límite de accesos', () => {
    expect(evaluateAccess({ ...base, accessCount: 2 }, now).allowed).toBe(true);
    expect(evaluateAccess({ ...base, accessCount: 3 }, now)).toEqual({ allowed: false, reason: 'MAX_ACCESS_REACHED' });
  });
});
