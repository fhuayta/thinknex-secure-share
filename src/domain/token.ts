import { createHmac, randomBytes, timingSafeEqual } from 'crypto';

/** Token opaco de 256 bits en base64url. Solo viaja en el link; nunca se persiste. */
export function generateShareToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Lo que se guarda en BD: HMAC-SHA256(secreto, token). Un volcado de la BD no permite reconstruir links. */
export function hashShareToken(secret: string, token: string): string {
  return createHmac('sha256', secret).update(token, 'utf8').digest('hex');
}

/** Formato válido: 43 caracteres base64url (32 bytes). Filtra basura antes de tocar la BD. */
export function isWellFormedToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

export function safeEqualHex(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}
