import { Controller, Get, Param, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { requestMeta } from '../auth/api-key.guard';
import { SharesService } from './shares.service';

/** Endpoint público del destinatario: el token del link es la credencial. */
@ApiTags('acceso público')
@Controller('s')
export class AccessController {
  constructor(private readonly shares: SharesService) {}

  @Get(':token')
  @ApiOperation({ summary: 'Abrir un link compartido (valida hash, expiración, revocación y límite de accesos)' })
  open(@Param('token') token: string, @Req() req: any) {
    return this.shares.access(token, requestMeta(req));
  }
}
