import { Logger } from '@nestjs/common';
import { Queryable } from '../db/database.service';
import { ChannelAdapter, DeliveryResult, fmtDate, ShareMessage, writeOutbox } from './channel-adapter';

/** Email SIMULADO: escribe en channel_outbox. En producción: SES / SendGrid / SMTP corporativo. */
export class EmailChannelAdapter implements ChannelAdapter {
  readonly channel = 'EMAIL' as const;
  private readonly logger = new Logger('EmailChannel');

  validateRecipient(recipient: string): string | null {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient) ? null : 'Para EMAIL el destinatario debe ser un correo válido';
  }

  async deliver(client: Queryable, msg: ShareMessage): Promise<DeliveryResult> {
    const subject = `${msg.senderName} compartió contigo: ${msg.documentTitle}`;
    const body =
      `Hola${msg.recipientName ? ' ' + msg.recipientName : ''},\n\n${msg.senderName} te compartió "${msg.documentTitle}".\n` +
      `Motivo: ${msg.purpose}\nAbrir: ${msg.link}\nEl enlace vence el ${fmtDate(msg.expiresAt)}.\n` +
      `Si no esperabas este correo, ignóralo.`;
    const outboxId = await writeOutbox(client, this.channel, msg, subject, body, 'SIMULATED_SENT');
    this.logger.log(`[simulado] email a ${msg.recipient} (outbox #${outboxId})`);
    return { status: 'SIMULATED_SENT', outboxId };
  }
}
