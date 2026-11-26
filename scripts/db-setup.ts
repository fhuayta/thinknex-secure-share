/* Uso: npm run db:setup [-- --reset]   (lee DATABASE_URL y SHARE_TOKEN_SECRET del entorno) */
import { Pool } from 'pg';
import { setupDatabase } from '../src/db/setup';

async function main() {
  const reset = process.argv.includes('--reset');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const secret = process.env.SHARE_TOKEN_SECRET;
  if (!secret) throw new Error('Falta SHARE_TOKEN_SECRET');
  await setupDatabase(pool, { reset, secret, log: console.log });
  await pool.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
