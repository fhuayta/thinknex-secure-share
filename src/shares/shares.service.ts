import {
  BadRequestException, ConflictException, ForbiddenException, GoneException, Inject, Injectable, NotFoundException,
} from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config';
import { AuditService } from '../audit/audit.service';
import { ChannelRegistry } from '../channels/channel.registry';
import { DatabaseService } from '../db/database.service';
import { DOCUMENT_SOURCE, DocumentSource } from '../documents/document-source';
import { DocumentsService } from '../documents/documents.service';
import { evaluateAccess } from '../domain/access-policy';
import { canReadAllAudit, canRevoke, canShare, canUseChannel, resolveTtlHours } from '../domain/share-policy';
import { generateShareToken, hashShareToken, isWellFormedToken } from '../domain/token';
import { User } from '../domain/types';
import { CreateShareDto } from './dto';

interface ReqMeta { ip: string | null; userAgent: string | null }

const CONFIDENTIAL_MAX_ACCESS = 3;

@Injectable()
export class SharesService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(DOCUMENT_SOURCE) private readonly source: DocumentSource,
    private readonly db: DatabaseService,
    private readonly docs: DocumentsService,
    private readonly audit: AuditService,
    private readonly channels: ChannelRegistry,
  ) {}

  /** P1 – Crear un share: permisos + clasificación -> token -> envío por canal -> auditoría. */
  async create(user: User, dto: CreateShareDto, meta: ReqMeta) {
    const doc = await this.docs.findById(dto.documentId);
    if (!doc) throw new NotFoundException('Documento no encontrado');

    const policy = canShare(user, doc);
    const channelPolicy = policy.ok ? canUseChannel(doc, dto.channel) : policy;
    if (!channelPolicy.ok) {
      // El intento rechazado también queda auditado (quién intentó compartir qué y por qué medio).
      await this.audit.appendStandalone({
        eventType: 'SHARE_REJECTED', actorType: 'USER', actorId: user.id, documentId: doc.id,
        channel: dto.channel, ...meta,
        details: { reason: channelPolicy.reason, recipient: dto.recipient, classification: doc.classification },
      });
      throw new ForbiddenException(channelPolicy.reason);
    }

    const adapter = this.channels.get(dto.channel);
    const recipientError = adapter.validateRecipient(dto.recipient);
    if (recipientError) throw new BadRequestException(recipientError);

    const ttlHours = resolveTtlHours(doc, dto.expiresInHours, this.config);
    const requestedMax = dto.maxAccess ?? this.config.defaultMaxAccess;
    const maxAccess = doc.classification === 'CONFIDENTIAL' ? Math.min(requestedMax, CONFIDENTIAL_MAX_ACCESS) : requestedMax;
    const adjustments: string[] = [];
    if (dto.expiresInHours && ttlHours < dto.expiresInHours) adjustments.push(`expiración recortada a ${ttlHours} h por clasificación ${doc.classification}`);
    if (maxAccess < requestedMax) adjustments.push(`máximo de accesos recortado a ${maxAccess} por clasificación ${doc.classification}`);
    const expiresAt = new Date(Date.now() + ttlHours * 3600_000);
    const token = generateShareToken();
    const tokenHash = hashShareToken(this.config.shareTokenSecret, token);
    const link = `${this.config.publicBaseUrl}/s/${token}`;

    return this.db.tx(async (client) => {
      const ins = await client.query(
        `INSERT INTO shares (document_id, shared_by, recipient, recipient_name, channel, purpose, token_hash, expires_at, max_access)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [doc.id, user.id, dto.recipient, dto.recipientName ?? null, dto.channel, dto.purpose, tokenHash, expiresAt.toISOString(), maxAccess],
      );
      const shareId: string = ins.rows[0].id;

      const created = await this.audit.append(client, {
        eventType: 'SHARE_CREATED', actorType: 'USER', actorId: user.id, shareId, documentId: doc.id,
        channel: dto.channel, ...meta,
        details: {
          recipient: dto.recipient, recipientName: dto.recipientName ?? null, purpose: dto.purpose,
          classification: doc.classification, expiresAt: expiresAt.toISOString(), maxAccess,
        },
      });

      const delivery = await adapter.deliver(client, {
        shareId, recipient: dto.recipient, recipientName: dto.recipientName, senderName: user.name,
        documentTitle: doc.title, purpose: dto.purpose, link, expiresAt,
      });

      const sent = await this.audit.append(client, {
        eventType: 'SHARE_SENT', actorType: 'SYSTEM', actorId: user.id, shareId, documentId: doc.id,
        channel: dto.channel, details: { status: delivery.status, outboxId: delivery.outboxId, simulated: true },
      });

      return {
        shareId,
        documentId: doc.id,
        documentTitle: doc.title,
        classification: doc.classification,
        channel: dto.channel,
        recipient: dto.recipient,
        expiresAt: expiresAt.toISOString(),
        maxAccess,
        delivery: delivery.status,
        policyAdjustments: adjustments,
        // El link solo vuelve al remitente si el medio es LINK; en EMAIL/WHATSAPP va solo al destinatario.
        link: delivery.linkForSender,
        auditEventIds: [created.id, sent.id],
      };
    });
  }

  /** P1 – Acceso del destinatario por link. Todo intento (exitoso o no) queda auditado. */
  async access(token: string, meta: ReqMeta) {
    const tokenHash = hashShareToken(this.config.shareTokenSecret, token);
    const rows = isWellFormedToken(token)
      ? await this.db.query(
          `SELECT s.*, d.title, d.classification, d.external_ref, u.name AS shared_by_name
             FROM shares s JOIN documents d ON d.id = s.document_id JOIN users u ON u.id = s.shared_by
            WHERE s.token_hash = $1`, [tokenHash])
      : [];
    const s = rows[0];
    const now = new Date();
    const decision = evaluateAccess(
      s ? { id: s.id, expiresAt: new Date(s.expires_at), maxAccess: s.max_access, accessCount: s.access_count, revokedAt: s.revoked_at } : null,
      now,
    );

    if (!decision.allowed) {
      await this.logDenied(s, decision.reason, tokenHash, meta);
      this.throwDenied(decision.reason);
    }

    const result = await this.db.tx(async (client) => {
      // Incremento atómico: protege el límite de accesos ante aperturas concurrentes.
      const upd = await client.query(
        `UPDATE shares SET access_count = access_count + 1
          WHERE id = $1 AND revoked_at IS NULL AND expires_at > $2 AND access_count < max_access
          RETURNING access_count, max_access`,
        [s.id, now.toISOString()],
      );
      if (!upd.rows[0]) return null;
      const accessNumber = upd.rows[0].access_count as number;
      const evt = await this.audit.append(client, {
        eventType: 'SHARE_ACCESSED', actorType: 'RECIPIENT', actorId: null, shareId: s.id, documentId: s.document_id,
        channel: s.channel, ...meta, details: { recipient: s.recipient, accessNumber, maxAccess: s.max_access },
      });
      return { accessNumber, maxAccess: upd.rows[0].max_access as number, eventId: evt.id };
    });

    if (!result) {
      await this.logDenied(s, 'MAX_ACCESS_REACHED', tokenHash, meta);
      this.throwDenied('MAX_ACCESS_REACHED');
    }

    const content = await this.source.fetchContent(s.external_ref);
    return {
      document: { id: s.document_id, title: s.title, classification: s.classification, ...content },
      sharedBy: s.shared_by_name,
      watermark: `Compartido por ${s.shared_by_name} con ${s.recipient} · acceso ${result!.accessNumber}/${result!.maxAccess}`,
      accessesRemaining: result!.maxAccess - result!.accessNumber,
      expiresAt: new Date(s.expires_at).toISOString(),
      auditEventId: result!.eventId,
    };
  }

  private async logDenied(s: any, reason: string, tokenHash: string, meta: ReqMeta) {
    await this.audit.appendStandalone({
      eventType: 'ACCESS_DENIED', actorType: 'RECIPIENT', actorId: null,
      shareId: s?.id ?? null, documentId: s?.document_id ?? null, channel: s?.channel ?? null, ...meta,
      // Solo una huella corta del hash: nunca el token.
      details: { reason, recipient: s?.recipient ?? null, tokenFingerprint: tokenHash.slice(0, 12) },
    });
  }

  private throwDenied(reason: string): never {
    // Mensaje genérico hacia afuera: no revela si el link existió.
    if (reason === 'TOKEN_INVALID') throw new NotFoundException('Enlace no válido');
    throw new GoneException('Este enlace ya no está disponible. Pide uno nuevo a quien te lo compartió.');
  }

  /** P2 – Revocar. */
  async revoke(user: User, shareId: string, reason: string, meta: ReqMeta) {
    if (!/^[0-9a-f-]{36}$/i.test(shareId)) throw new NotFoundException('Share no encontrado');
    return this.db.tx(async (client) => {
      const rows = await this.db.query('SELECT * FROM shares WHERE id = $1 FOR UPDATE', [shareId], client);
      const s = rows[0];
      if (!s) throw new NotFoundException('Share no encontrado');
      const doc = (await this.docs.findById(s.document_id, client))!;
      if (!canRevoke(user, { sharedBy: s.shared_by }, doc)) {
        throw new ForbiddenException('Solo quien compartió, el dueño del documento o un ADMIN pueden revocar');
      }
      if (s.revoked_at) throw new ConflictException('El share ya estaba revocado');
      const now = new Date();
      await client.query('UPDATE shares SET revoked_at = $2, revoked_by = $3, revoke_reason = $4 WHERE id = $1',
        [shareId, now.toISOString(), user.id, reason]);
      const evt = await this.audit.append(client, {
        eventType: 'SHARE_REVOKED', actorType: 'USER', actorId: user.id, shareId, documentId: s.document_id,
        channel: s.channel, ...meta, details: { reason, accessCountAtRevoke: s.access_count },
      });
      return { shareId, revokedAt: now.toISOString(), revokedBy: user.id, auditEventId: evt.id };
    });
  }

  /** Lista de shares visibles: los propios (MEMBER) o todos (ADMIN/AUDITOR). */
  async list(user: User) {
    const all = canReadAllAudit(user);
    const rows = await this.db.query(
      `SELECT s.id, s.document_id, d.title, s.shared_by, s.recipient, s.channel, s.purpose, s.expires_at,
              s.max_access, s.access_count, s.revoked_at, s.created_at
         FROM shares s JOIN documents d ON d.id = s.document_id
        ${all ? '' : 'WHERE s.shared_by = $1 OR d.owner_id = $1'}
        ORDER BY s.created_at DESC LIMIT 100`, all ? [] : [user.id]);
    const now = Date.now();
    return rows.map((r) => ({
      id: r.id, documentId: r.document_id, documentTitle: r.title, sharedBy: r.shared_by, recipient: r.recipient,
      channel: r.channel, purpose: r.purpose, expiresAt: r.expires_at, maxAccess: r.max_access, accessCount: r.access_count,
      status: r.revoked_at ? 'REVOKED' : new Date(r.expires_at).getTime() <= now ? 'EXPIRED'
        : r.access_count >= r.max_access ? 'EXHAUSTED' : 'ACTIVE',
    }));
  }
}
