import { generateShareToken, hashShareToken, isWellFormedToken, safeEqualHex } from '../../src/domain/token';

const SECRET = 'x'.repeat(64); // secreto de prueba, no real

describe('Token de los links', () => {
  it('genera tokens de 256 bits en base64url, únicos', () => {
    const a = generateShareToken();
    const b = generateShareToken();
    expect(a).toHaveLength(43);
    expect(isWellFormedToken(a)).toBe(true);
    expect(a).not.toEqual(b);
  });

  it('el hash es determinista para el mismo secreto y distinto con otro secreto', () => {
    const t = generateShareToken();
    expect(hashShareToken(SECRET, t)).toEqual(hashShareToken(SECRET, t));
    expect(hashShareToken(SECRET, t)).not.toEqual(hashShareToken('y'.repeat(64), t));
  });

  it('el hash no contiene el token (no se puede reconstruir el link desde la BD)', () => {
    const t = generateShareToken();
    const h = hashShareToken(SECRET, t);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).not.toContain(t);
  });

  it('rechaza tokens mal formados', () => {
    expect(isWellFormedToken('')).toBe(false);
    expect(isWellFormedToken('abc')).toBe(false);
    expect(isWellFormedToken("' OR 1=1 --aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")).toBe(false);
  });

  it('comparación en tiempo constante', () => {
    const h = hashShareToken(SECRET, 'a');
    expect(safeEqualHex(h, h)).toBe(true);
    expect(safeEqualHex(h, hashShareToken(SECRET, 'b'))).toBe(false);
  });
});
