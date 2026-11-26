import { canRevoke, canShare, canUseChannel, resolveTtlHours } from '../../src/domain/share-policy';
import { DocumentMeta, User } from '../../src/domain/types';

const ana: User = { id: 'usr_ana', name: 'Ana', email: 'a@x.test', role: 'MEMBER', area: 'LEGAL' };
const bruno: User = { id: 'usr_bruno', name: 'Bruno', email: 'b@x.test', role: 'MEMBER', area: 'VENTAS' };
const carla: User = { id: 'usr_carla', name: 'Carla', email: 'c@x.test', role: 'ADMIN', area: 'TI' };
const diego: User = { id: 'usr_diego', name: 'Diego', email: 'd@x.test', role: 'AUDITOR', area: 'CUMPLIMIENTO' };
const doc = (classification: DocumentMeta['classification']): DocumentMeta =>
  ({ id: 'd', externalRef: 'X', title: 'T', classification, area: 'LEGAL', ownerId: 'usr_ana' });
const limits = { defaultTtlHours: 72, maxTtlHours: 168, confidentialMaxTtlHours: 24 };

describe('Política de compartición', () => {
  it('CONFIDENTIAL: solo dueño o ADMIN', () => {
    expect(canShare(ana, doc('CONFIDENTIAL')).ok).toBe(true);
    expect(canShare(carla, doc('CONFIDENTIAL')).ok).toBe(true);
    expect(canShare(bruno, doc('CONFIDENTIAL')).ok).toBe(false);
  });
  it('INTERNAL: misma área, dueño o ADMIN', () => {
    expect(canShare({ ...bruno, area: 'LEGAL' }, doc('INTERNAL')).ok).toBe(true);
    expect(canShare(bruno, doc('INTERNAL')).ok).toBe(false);
  });
  it('PUBLIC: cualquiera salvo AUDITOR', () => {
    expect(canShare(bruno, doc('PUBLIC')).ok).toBe(true);
    expect(canShare(diego, doc('PUBLIC')).ok).toBe(false);
  });
  it('CONFIDENTIAL no se comparte como LINK suelto', () => {
    expect(canUseChannel(doc('CONFIDENTIAL'), 'LINK').ok).toBe(false);
    expect(canUseChannel(doc('CONFIDENTIAL'), 'EMAIL').ok).toBe(true);
  });
  it('la expiración se recorta según clasificación', () => {
    expect(resolveTtlHours(doc('CONFIDENTIAL'), 100, limits)).toBe(24);
    expect(resolveTtlHours(doc('INTERNAL'), 500, limits)).toBe(168);
    expect(resolveTtlHours(doc('PUBLIC'), undefined, limits)).toBe(72);
  });
  it('revocar: quien compartió, dueño o ADMIN', () => {
    expect(canRevoke(bruno, { sharedBy: 'usr_bruno' }, doc('PUBLIC'))).toBe(true);
    expect(canRevoke(ana, { sharedBy: 'usr_bruno' }, doc('PUBLIC'))).toBe(true);
    expect(canRevoke(diego, { sharedBy: 'usr_bruno' }, doc('PUBLIC'))).toBe(false);
  });
});
