import { BadRequestException, Injectable } from '@nestjs/common';
import { Channel } from '../domain/types';
import { ChannelAdapter } from './channel-adapter';
import { EmailChannelAdapter } from './email.adapter';
import { LinkChannelAdapter } from './link.adapter';
import { WhatsAppChannelAdapter } from './whatsapp.adapter';

@Injectable()
export class ChannelRegistry {
  private readonly adapters = new Map<Channel, ChannelAdapter>(
    [new EmailChannelAdapter(), new WhatsAppChannelAdapter(), new LinkChannelAdapter()].map((a) => [a.channel, a]),
  );

  get(channel: Channel): ChannelAdapter {
    const a = this.adapters.get(channel);
    if (!a) throw new BadRequestException(`Canal no soportado: ${channel}`);
    return a;
  }
}
