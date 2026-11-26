/** Configuración leída SOLO desde variables de entorno (sin secretos en el código). */
export interface AppConfig {
  port: number;
  publicBaseUrl: string;
  databaseUrl: string;
  shareTokenSecret: string;
  defaultTtlHours: number;
  maxTtlHours: number;
  confidentialMaxTtlHours: number;
  defaultMaxAccess: number;
  enableDevOutbox: boolean;
  openaiApiKey?: string;
  openaiModel: string;
  autoSetupDb: boolean;
}

function num(name: string, def: number): number {
  const v = process.env[name];
  if (v === undefined || v === '') return def;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`Variable ${name} inválida: ${v}`);
  return n;
}

export function loadConfig(): AppConfig {
  const secret = process.env.SHARE_TOKEN_SECRET ?? '';
  if (secret.length < 32 || secret.startsWith('reemplazar')) {
    throw new Error('SHARE_TOKEN_SECRET es obligatorio y debe tener al menos 32 caracteres; genera uno con ./scripts/init-env.sh o `openssl rand -hex 32`.');
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL es obligatorio (ver .env.example).');
  return {
    port: num('PORT', 3000),
    publicBaseUrl: (process.env.PUBLIC_BASE_URL ?? 'http://localhost:3000').replace(/\/$/, ''),
    databaseUrl,
    shareTokenSecret: secret,
    defaultTtlHours: num('SHARE_DEFAULT_TTL_HOURS', 72),
    maxTtlHours: num('SHARE_MAX_TTL_HOURS', 168),
    confidentialMaxTtlHours: num('SHARE_CONFIDENTIAL_MAX_TTL_HOURS', 24),
    defaultMaxAccess: num('SHARE_DEFAULT_MAX_ACCESS', 5),
    enableDevOutbox: process.env.ENABLE_DEV_OUTBOX === 'true',
    openaiApiKey: process.env.OPENAI_API_KEY || undefined,
    openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    autoSetupDb: process.env.DB_AUTO_SETUP !== 'false',
  };
}

export const APP_CONFIG = Symbol('APP_CONFIG');
