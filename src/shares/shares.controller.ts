import { Body, Controller, Get, HttpCode, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { ApiKeyGuard, CurrentUser, requestMeta } from '../auth/api-key.guard';
import { User } from '../domain/types';
import { CreateShareDto, RevokeShareDto } from './dto';
import { SharesService } from './shares.service';

@ApiTags('shares')
@ApiSecurity('api-key')
@UseGuards(ApiKeyGuard)
@Controller('shares')
export class SharesController {
  constructor(private readonly shares: SharesService) {}

  @Post()
  @ApiOperation({ summary: 'P1 – Compartir un documento (valida permisos y clasificación, envía por el canal, audita)' })
  create(@CurrentUser() user: User, @Body() dto: CreateShareDto, @Req() req: any) {
    return this.shares.create(user, dto, requestMeta(req));
  }

  @Get()
  @ApiOperation({ summary: 'Shares visibles para el usuario, con su estado' })
  list(@CurrentUser() user: User) {
    return this.shares.list(user);
  }

  @Post(':id/revoke')
  @HttpCode(200)
  @ApiOperation({ summary: 'P2 – Revocar un share (el link deja de funcionar de inmediato)' })
  revoke(@CurrentUser() user: User, @Param('id') id: string, @Body() dto: RevokeShareDto, @Req() req: any) {
    return this.shares.revoke(user, id, dto.reason, requestMeta(req));
  }
}
