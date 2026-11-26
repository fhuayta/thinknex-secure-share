import { Controller, Get, Param, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { requestMeta } from '../auth/api-key.guard';
import { SharesService } from './shares.service';

/** Endpoint PÚBLICO que abre el destinatario (sin API key: el token del link es la credencial). */
@ApiTags('acceso público')
@Controller('s')
export class AccessController {
  constructor(private readonly shares: SharesService) {}

  @Get(':token')
  @ApiOperation({ summary: 'P1 – Abrir un link compartido (valida hash, expiración, revocación y límite de accesos)' })
  open(@Param('token') token: string, @Req() req: any) {
    return this.shares.access(token, requestMeta(req));
  }
}
