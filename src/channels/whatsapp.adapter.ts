import { Logger } from '@nestjs/common';
import { Queryable } from '../db/database.service';
import { ChannelAdapter, DeliveryResult, fmtDate, ShareMessage, writeOutbox } from './channel-adapter';

/** WhatsApp SIMULADO. En producción: WhatsApp Business Cloud API con plantilla aprobada. */
export class WhatsAppChannelAdapter implements ChannelAdapter {
  readonly channel = 'WHATSAPP' as const;
  private readonly logger = new Logger('WhatsAppChannel');

  validateRecipient(recipient: string): string | null {
    return /^\+[1-9]\d{7,14}$/.test(recipient) ? null : 'Para WHATSAPP el destinatario debe ser un teléfono E.164 (ej. +56911111111)';
  }

  async deliver(client: Queryable, msg: ShareMessage): Promise<DeliveryResult> {
    const body = `${msg.senderName} te compartió "${msg.documentTitle}". Abrir: ${msg.link} (vence ${fmtDate(msg.expiresAt)})`;
    const outboxId = await writeOutbox(client, this.channel, msg, null, body, 'SIMULATED_SENT');
    this.logger.log(`[simulado] WhatsApp a ${msg.recipient} (outbox #${outboxId})`);
    return { status: 'SIMULATED_SENT', outboxId };
  }
}
