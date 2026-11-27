import { Module } from '@nestjs/common';
import { AuditAssistantService } from './assistant/audit-assistant.service';
import { AuditController } from './audit/audit.controller';
import { AuditService } from './audit/audit.service';
import { ApiKeyGuard } from './auth/api-key.guard';
import { ChannelRegistry } from './channels/channel.registry';
import { APP_CONFIG, loadConfig } from './config';
import { DatabaseService } from './db/database.service';
import { OutboxController } from './dev/outbox.controller';
import { DOCUMENT_SOURCE, MockDocumentSource } from './documents/document-source';
import { DocumentsController } from './documents/documents.controller';
import { DocumentsService } from './documents/documents.service';
import { HealthController } from './health/health.controller';
import { AccessController } from './shares/access.controller';
import { SharesController } from './shares/shares.controller';
import { SharesService } from './shares/shares.service';

@Module({
  controllers: [
    HealthController,
    DocumentsController,
    SharesController,
    AccessController,
    AuditController,
    OutboxController,
  ],
  providers: [
    { provide: APP_CONFIG, useFactory: loadConfig },
    { provide: DOCUMENT_SOURCE, useClass: MockDocumentSource },
    DatabaseService, ApiKeyGuard, DocumentsService, AuditService, ChannelRegistry, SharesService, AuditAssistantService,
  ],
})
export class AppModule {}
