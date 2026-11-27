import { createHmac, randomBytes, timingSafeEqual } from 'crypto';

/** Token opaco de 256 bits (base64url). Solo viaja en el link. */
export function generateShareToken(): string {
  return randomBytes(32).toString('base64url');
}

/** HMAC-SHA256(secreto, token) — lo único que se persiste. */
export function hashShareToken(secret: string, token: string): string {
  return createHmac('sha256', secret).update(token, 'utf8').digest('hex');
}

/** 43 chars base64url (= 32 bytes). Evita hits inútiles a la BD. */
export function isWellFormedToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

export function safeEqualHex(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}
