import { CanActivate, createParamDecorator, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash } from 'crypto';
import { DatabaseService } from '../db/database.service';
import { User } from '../domain/types';

/**
 * Autenticación SIMULADA para el prototipo: cada usuario ficticio tiene una API key
 * (header X-API-Key). En la BD solo está su SHA-256. En producción esto se reemplaza por
 * el SSO/IdP corporativo (OIDC) y el guard leería el JWT.
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private readonly db: DatabaseService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const key = req.headers['x-api-key'];
    if (typeof key !== 'string' || !key) throw new UnauthorizedException('Falta el header X-API-Key');
    const hash = createHash('sha256').update(key).digest('hex');
    const rows = await this.db.query<User>(
      'SELECT id, name, email, role, area FROM users WHERE api_key_hash = $1 AND active',
      [hash],
    );
    if (!rows[0]) throw new UnauthorizedException('API key inválida');
    req.user = rows[0];
    return true;
  }
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): User => {
  return ctx.switchToHttp().getRequest().user;
});

export function requestMeta(req: any): { ip: string | null; userAgent: string | null } {
  return { ip: req.ip ?? null, userAgent: (req.headers?.['user-agent'] as string) ?? null };
}
