import { Queryable } from '../db/database.service';
import { ChannelAdapter, DeliveryResult, ShareMessage, writeOutbox } from './channel-adapter';

/**
 * LINK directo: no se envía nada; el link se devuelve al remitente (que lo pega donde quiera).
 * Igual queda registrado en outbox y auditoría como medio "LINK".
 */
export class LinkChannelAdapter implements ChannelAdapter {
  readonly channel = 'LINK' as const;

  validateRecipient(recipient: string): string | null {
    return recipient.trim().length >= 3 ? null : 'Para LINK indicar a quién va dirigido (nombre o referencia)';
  }

  async deliver(client: Queryable, msg: ShareMessage): Promise<DeliveryResult> {
    const outboxId = await writeOutbox(client, this.channel, msg, null, `Link entregado al remitente para: ${msg.recipient}`, 'RETURNED_TO_SENDER');
    return { status: 'RETURNED_TO_SENDER', outboxId, linkForSender: msg.link };
  }
}
