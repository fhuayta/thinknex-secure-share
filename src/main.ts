import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { createApp } from './bootstrap';
import { APP_CONFIG, AppConfig } from './config';

async function main() {
  const app = await createApp();
  const config = app.get<AppConfig>(APP_CONFIG);
  await app.listen(config.port, '0.0.0.0');
  Logger.log(`API en ${config.publicBaseUrl}  ·  Swagger en ${config.publicBaseUrl}/docs`, 'Bootstrap');
  if (config.openaiApiKey) Logger.log('P3: /audit/ask usará LLM (OPENAI_API_KEY definido)', 'Bootstrap');
}
main();
