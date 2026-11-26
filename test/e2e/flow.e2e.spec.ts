/**
 * Prueba de integración contra un Postgres real.
 * Se ejecuta solo si TEST_DATABASE_URL está definido (la BD se BORRA y recrea).
 *   TEST_DATABASE_URL=postgres://thinknex:...@localhost:5432/thinknex_test npm run test:e2e
 */
import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp } from '../../src/bootstrap';
import { DatabaseService } from '../../src/db/database.service';
import { setupDatabase } from '../../src/db/setup';

const TEST_DB = process.env.TEST_DATABASE_URL;
const d = TEST_DB ? describe : describe.skip;

d('E2E – flujo completo contra Postgres', () => {
  let app: INestApplication;
  let db: DatabaseService;
  const ANA = { 'X-API-Key': 'demo-ana-legal' };
  const BRUNO = { 'X-API-Key': 'demo-bruno-ventas' };
  const DIEGO = { 'X-API-Key': 'demo-diego-auditor' };

  beforeAll(async () => {
    process.env.DATABASE_URL = TEST_DB;
    process.env.SHARE_TOKEN_SECRET = 'test-secret-solo-para-tests-0123456789abcdef'; // valor de prueba
    process.env.DB_AUTO_SETUP = 'false';
    process.env.ENABLE_DEV_OUTBOX = 'true';
    app = await createApp({ logger: false });
    await app.init();
    db = app.get(DatabaseService);
    await setupDatabase(db.pool, { reset: true, secret: process.env.SHARE_TOKEN_SECRET });
  });
  afterAll(async () => app?.close());

  const server = () => app.getHttpServer();
  async function shareByEmail(extra: Record<string, unknown> = {}) {
    const res = await request(server()).post('/shares').set(ANA).send({
      documentId: 'doc_contrato_acme', channel: 'EMAIL', recipient: 'paula@cliente-ficticio.test',
      purpose: 'Revisión del contrato', ...extra,
    }).expect(201);
    const outbox = await request(server()).get('/dev/outbox').query({ recipient: 'paula@cliente-ficticio.test' }).expect(200);
    const token = (outbox.body[0].body as string).match(/\/s\/([A-Za-z0-9_-]{43})/)![1];
    return { shareId: res.body.shareId as string, token, body: res.body };
  }

  it('sin API key → 401', async () => {
    await request(server()).get('/documents').expect(401);
  });

  it('crear share por EMAIL: no devuelve el link al remitente y guarda solo el hash', async () => {
    const { shareId, token, body } = await shareByEmail({ expiresInHours: 100 });
    expect(body.link).toBeUndefined();
    expect(body.policyAdjustments.length).toBeGreaterThan(0);
    const rows = await db.query('SELECT token_hash FROM shares WHERE id = $1', [shareId]);
    expect(rows[0].token_hash).not.toContain(token);
  });

  it('acceso válido y luego token inválido', async () => {
    const { token } = await shareByEmail();
    const ok = await request(server()).get(`/s/${token}`).expect(200);
    expect(ok.body.document.content).toContain('ficticio');
    await request(server()).get(`/s/${'A'.repeat(43)}`).expect(404);
  });

  it('link expirado → 410 y ACCESS_DENIED(EXPIRED)', async () => {
    const { shareId, token } = await shareByEmail();
    await db.query(`UPDATE shares SET expires_at = now() - interval '1 minute' WHERE id = $1`, [shareId]);
    await request(server()).get(`/s/${token}`).expect(410);
    const audit = await request(server()).get('/audit').query({ shareId, eventType: 'ACCESS_DENIED' }).set(DIEGO).expect(200);
    expect(audit.body[0].details.reason).toBe('EXPIRED');
  });

  it('revocación: solo autorizados, y el link deja de funcionar', async () => {
    const { shareId, token } = await shareByEmail();
    await request(server()).post(`/shares/${shareId}/revoke`).set(BRUNO).send({ reason: 'no corresponde' }).expect(403);
    await request(server()).post(`/shares/${shareId}/revoke`).set(ANA).send({ reason: 'ya no se necesita' }).expect(200);
    await request(server()).post(`/shares/${shareId}/revoke`).set(ANA).send({ reason: 'otra vez' }).expect(409);
    await request(server()).get(`/s/${token}`).expect(410);
  });

  it('límite de accesos (CONFIDENTIAL: máx. 3)', async () => {
    const { token } = await shareByEmail({ maxAccess: 10 });
    for (let i = 0; i < 3; i++) await request(server()).get(`/s/${token}`).expect(200);
    await request(server()).get(`/s/${token}`).expect(410);
  });

  it('permisos: Bruno no puede compartir el CONFIDENTIAL de Ana y queda SHARE_REJECTED', async () => {
    await request(server()).post('/shares').set(BRUNO).send({
      documentId: 'doc_contrato_acme', channel: 'EMAIL', recipient: 'x@y.test', purpose: 'intento indebido',
    }).expect(403);
    const audit = await request(server()).get('/audit').query({ userId: 'usr_bruno', eventType: 'SHARE_REJECTED' }).set(DIEGO).expect(200);
    expect(audit.body.length).toBeGreaterThan(0);
  });

  it('auditoría filtrada por permisos: un MEMBER no ve eventos ajenos', async () => {
    const all = await request(server()).get('/audit').query({ documentId: 'doc_contrato_acme' }).set(DIEGO).expect(200);
    const bruno = await request(server()).get('/audit').query({ documentId: 'doc_contrato_acme' }).set(BRUNO).expect(200);
    expect(bruno.body.length).toBeLessThan(all.body.length);
    expect(bruno.body.every((e: any) => e.actorId === 'usr_bruno')).toBe(true);
    await request(server()).get('/audit/verify').set(BRUNO).expect(403);
  });

  it('append-only: UPDATE directo sobre audit_events falla por trigger', async () => {
    await expect(db.query(`UPDATE audit_events SET ip = '1.1.1.1' WHERE id = 1`)).rejects.toThrow(/append-only/);
    await expect(db.query(`DELETE FROM audit_events WHERE id = 1`)).rejects.toThrow(/append-only/);
  });

  it('cadena íntegra y detección de alteración (con el trigger desactivado por un "DBA malicioso")', async () => {
    let v = await request(server()).get('/audit/verify').set(DIEGO).expect(200);
    expect(v.body.valid).toBe(true);
    await db.tx(async (c) => {
      await c.query('ALTER TABLE audit_events DISABLE TRIGGER trg_audit_no_update');
      await c.query(`UPDATE audit_events SET details = details || '{"recipient":"atacante@x.test"}' WHERE id = 2`);
      await c.query('ALTER TABLE audit_events ENABLE TRIGGER trg_audit_no_update');
    });
    v = await request(server()).get('/audit/verify').set(DIEGO).expect(200);
    expect(v.body).toMatchObject({ valid: false, firstInvalidEventId: 2 });
  });

  it('P3: /audit/ask responde sin API key y cita eventos', async () => {
    const res = await request(server()).post('/audit/ask').set(DIEGO)
      .send({ question: '¿Quién compartió el contrato ACME?' }).expect(200);
    expect(res.body.mode).toBe('deterministic');
    expect(res.body.citations.length).toBeGreaterThan(0);
    expect(res.body.answer).toMatch(/\[evt #\d+\]/);
  });
});
