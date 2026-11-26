import { ChainedEvent, computeEventHash, GENESIS_HASH, verifyChain, canonicalJson } from '../../src/domain/hash-chain';

function buildChain(n: number): ChainedEvent[] {
  const out: ChainedEvent[] = [];
  let prev = GENESIS_HASH;
  for (let i = 1; i <= n; i++) {
    const f = {
      id: i, eventType: 'SHARE_CREATED', occurredAt: new Date(Date.UTC(2026, 10, 20, 10, i)), actorType: 'USER',
      actorId: 'usr_ana', shareId: null, documentId: 'doc_contrato_acme', channel: 'EMAIL', ip: '10.0.0.1',
      userAgent: 'jest', details: { recipient: `r${i}@x.test`, n: i }, prevHash: prev,
    };
    const e = { ...f, hash: computeEventHash(f) };
    out.push(e);
    prev = e.hash;
  }
  return out;
}

describe('Cadena de hashes de auditoría', () => {
  it('una cadena íntegra verifica OK', () => {
    const r = verifyChain(buildChain(5));
    expect(r).toMatchObject({ valid: true, checkedEvents: 5, firstInvalidEventId: null });
  });

  it('JSON canónico: el orden de claves no cambia el hash (JSONB reordena)', () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: 3 } })).toEqual(canonicalJson({ a: { c: 3, d: 2 }, b: 1 }));
  });

  it('detecta un campo alterado (contenido)', () => {
    const c = buildChain(5);
    c[2] = { ...c[2], details: { ...c[2].details, recipient: 'atacante@x.test' } };
    expect(verifyChain(c)).toMatchObject({ valid: false, firstInvalidEventId: 3 });
  });

  it('detecta un cambio de fecha', () => {
    const c = buildChain(4);
    c[1] = { ...c[1], occurredAt: new Date(c[1].occurredAt.getTime() + 60_000) };
    expect(verifyChain(c).firstInvalidEventId).toBe(2);
  });

  it('detecta un evento borrado', () => {
    const c = buildChain(5);
    c.splice(1, 1);
    const r = verifyChain(c);
    expect(r.valid).toBe(false);
    expect(r.firstInvalidEventId).toBe(3);
    expect(r.problem).toMatch(/prev_hash/);
  });

  it('detecta si el atacante recalcula el hash del evento alterado (rompe el enlace siguiente)', () => {
    const c = buildChain(5);
    const tampered = { ...c[2], details: { recipient: 'atacante@x.test' } };
    tampered.hash = computeEventHash(tampered);
    c[2] = tampered;
    expect(verifyChain(c)).toMatchObject({ valid: false, firstInvalidEventId: 4 });
  });
});
