import { parseQuestion } from '../../src/domain/question-parser';

const catalog = {
  documents: [
    { id: 'doc_contrato_acme', title: 'Contrato de servicios ACME Ltda. 2026', externalRef: 'DMS-2026-0001' },
    { id: 'doc_ventas_q3', title: 'Informe de ventas Q3 2026', externalRef: 'DMS-2026-0004' },
  ],
  users: [{ id: 'usr_ana', name: 'Ana Rojas' }, { id: 'usr_bruno', name: 'Bruno Díaz' }],
};
const now = new Date(2026, 10, 26, 12, 0, 0); // jueves 26-nov-2026 (hora local)

describe('parser de preguntas de auditoría', () => {
  it('documento + tipo de evento', () => {
    const p = parseQuestion('¿Quién compartió el contrato ACME?', now, catalog);
    expect(p.documentIds).toEqual(['doc_contrato_acme']);
    expect(p.eventTypes).toEqual(['SHARE_CREATED']);
  });
  it('usuario + canal', () => {
    const p = parseQuestion('¿Qué envió Bruno por WhatsApp?', now, catalog);
    expect(p.userIds).toEqual(['usr_bruno']);
    expect(p.channel).toBe('WHATSAPP');
  });
  it('"semana pasada" = lunes a lunes anterior', () => {
    const p = parseQuestion('accesos denegados la semana pasada', now, catalog);
    expect(p.eventTypes).toEqual(['ACCESS_DENIED', 'SHARE_REJECTED']);
    expect(p.from).toEqual(new Date(2026, 10, 16));
    expect(p.to).toEqual(new Date(2026, 10, 23));
  });
  it('rango de fechas ISO', () => {
    const p = parseQuestion('revocaciones entre 2026-11-01 y 2026-11-10', now, catalog);
    expect(p.eventTypes).toEqual(['SHARE_REVOKED']);
    expect(p.from).toEqual(new Date('2026-11-01T00:00:00'));
    expect(p.to).toEqual(new Date('2026-11-11T00:00:00'));
  });
  it('sin filtros reconocibles no inventa nada', () => {
    const p = parseQuestion('hola', now, catalog);
    expect(p.documentIds).toBeUndefined();
    expect(p.interpretation[0]).toMatch(/sin filtros/);
  });
});
