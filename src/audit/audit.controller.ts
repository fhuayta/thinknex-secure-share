import { Body, Controller, ForbiddenException, Get, HttpCode, Post, Query, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { AuditAssistantService } from '../assistant/audit-assistant.service';
import { ApiKeyGuard, CurrentUser } from '../auth/api-key.guard';
import { canReadAllAudit } from '../domain/share-policy';
import { AUDIT_EVENT_TYPES, User } from '../domain/types';
import { AskAuditDto } from '../shares/dto';
import { AuditService } from './audit.service';

function parseDate(v?: string): Date | undefined {
  if (!v) return undefined;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

@ApiTags('auditoría')
@ApiSecurity('api-key')
@UseGuards(ApiKeyGuard)
@Controller('audit')
export class AuditController {
  constructor(private readonly audit: AuditService, private readonly assistant: AuditAssistantService) {}

  @Get()
  @ApiOperation({ summary: 'P2 – Consultar auditoría (filtrada por permisos): quién, cuándo, qué medio' })
  @ApiQuery({ name: 'documentId', required: false })
  @ApiQuery({ name: 'userId', required: false, description: 'Actor (quien compartió / revocó)' })
  @ApiQuery({ name: 'eventType', required: false, enum: AUDIT_EVENT_TYPES })
  @ApiQuery({ name: 'channel', required: false, enum: ['EMAIL', 'WHATSAPP', 'LINK'] })
  @ApiQuery({ name: 'shareId', required: false })
  @ApiQuery({ name: 'from', required: false, description: 'ISO 8601, ej. 2026-11-01' })
  @ApiQuery({ name: 'to', required: false, description: 'ISO 8601 (exclusivo)' })
  @ApiQuery({ name: 'limit', required: false })
  find(
    @CurrentUser() user: User,
    @Query('documentId') documentId?: string,
    @Query('userId') userId?: string,
    @Query('eventType') eventType?: string,
    @Query('channel') channel?: string,
    @Query('shareId') shareId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
  ) {
    return this.audit.find(user, {
      documentIds: documentId ? [documentId] : undefined,
      userIds: userId ? [userId] : undefined,
      eventTypes: eventType ? [eventType] : undefined,
      channel, shareId: shareId && /^[0-9a-f-]{36}$/i.test(shareId) ? shareId : undefined,
      from: parseDate(from), to: parseDate(to), limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('verify')
  @ApiOperation({ summary: 'P2 – Verificar integridad de la cadena de hashes (detecta alteraciones). Solo ADMIN/AUDITOR' })
  verify(@CurrentUser() user: User) {
    if (!canReadAllAudit(user)) throw new ForbiddenException('Solo ADMIN o AUDITOR');
    return this.audit.verify();
  }

  @Post('ask')
  @HttpCode(200)
  @ApiOperation({ summary: 'P3 (opcional) – Preguntas en lenguaje natural sobre la auditoría, con citas a eventos' })
  ask(@CurrentUser() user: User, @Body() dto: AskAuditDto) {
    return this.assistant.ask(user, dto.question);
  }
}
