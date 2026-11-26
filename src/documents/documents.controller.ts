import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { ApiKeyGuard, CurrentUser } from '../auth/api-key.guard';
import { canShare } from '../domain/share-policy';
import { User } from '../domain/types';
import { DocumentsService } from './documents.service';

@ApiTags('documentos')
@ApiSecurity('api-key')
@UseGuards(ApiKeyGuard)
@Controller()
export class DocumentsController {
  constructor(private readonly docs: DocumentsService) {}

  @Get('me')
  @ApiOperation({ summary: 'Usuario autenticado (según X-API-Key)' })
  me(@CurrentUser() user: User) {
    return user;
  }

  @Get('documents')
  @ApiOperation({ summary: 'Documentos del sistema existente (mock) y si el usuario puede compartirlos' })
  async list(@CurrentUser() user: User) {
    const all = await this.docs.listAll();
    return all.map((d) => {
      const policy = canShare(user, d);
      return { ...d, canShare: policy.ok, reason: policy.ok ? undefined : policy.reason };
    });
  }
}
