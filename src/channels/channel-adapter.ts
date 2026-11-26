import { Queryable } from '../db/database.service';
import { Channel } from '../domain/types';
import { displayTz, fmtDateTime } from '../display';

export interface ShareMessage {
  shareId: string;
  recipient: string;
  recipientName?: string | null;
  senderName: string;
  documentTitle: string;
  purpose: string;
  link: string;
  expiresAt: Date;
}

export interface DeliveryResult {
  status: 'SIMULATED_SENT' | 'RETURNED_TO_SENDER';
  outboxId: number;
  /** Solo el canal LINK devuelve el link al remitente para que lo entregue él mismo. */
  linkForSender?: string;
}

/**
 * Patrón Strategy: un adaptador por medio de envío. Agregar SMS, Teams o Slack
 * es crear una clase nueva y registrarla, sin tocar el servicio de shares.
 */
export interface ChannelAdapter {
  readonly channel: Channel;
  /** Devuelve un mensaje de error si el destinatario no es válido para el canal. */
  validateRecipient(recipient: string): string | null;
  deliver(client: Queryable, msg: ShareMessage): Promise<DeliveryResult>;
}

export async function writeOutbox(
  client: Queryable, channel: Channel, msg: ShareMessage, subject: string | null, body: string, status: string,
): Promise<number> {
  const res = await client.query(
    `INSERT INTO channel_outbox (share_id, channel, recipient, subject, body, status)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [msg.shareId, channel, msg.recipient, subject, body, status],
  );
  return Number(res.rows[0].id);
}

export function fmtDate(d: Date): string {
  return `${fmtDateTime(d)} (hora ${displayTz()})`;
}
