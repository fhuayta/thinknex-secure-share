import { Controller, Get, Inject, NotFoundException, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { APP_CONFIG, AppConfig } from '../config';
import { DatabaseService } from '../db/database.service';

/**
 * Outbox de demo: mensajes que los adaptadores de canal escribieron.
 * Solo con ENABLE_DEV_OUTBOX=true; no exponer en producción.
 */
@ApiTags('demo')
@Controller('dev/outbox')
export class OutboxController {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig, private readonly db: DatabaseService) {}

  @Get()
  @ApiOperation({ summary: 'Listar mensajes del outbox (solo si ENABLE_DEV_OUTBOX=true)' })
  @ApiQuery({ name: 'recipient', required: false })
  async list(@Query('recipient') recipient?: string) {
    if (!this.config.enableDevOutbox) throw new NotFoundException();
    return this.db.query(
      `SELECT id, share_id AS "shareId", channel, recipient, subject, body, status, created_at AS "createdAt"
         FROM channel_outbox ${recipient ? 'WHERE recipient = $1' : ''} ORDER BY id DESC LIMIT 50`,
      recipient ? [recipient] : [],
    );
  }
}
