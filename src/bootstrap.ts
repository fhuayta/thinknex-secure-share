import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { APP_CONFIG, AppConfig } from './config';
import { DatabaseService } from './db/database.service';
import { setupDatabase } from './db/setup';

export async function createApp(opts: { logger?: boolean } = {}): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule, { logger: opts.logger === false ? false : undefined });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  const config = app.get<AppConfig>(APP_CONFIG);

  if (config.autoSetupDb) {
    await setupDatabase(app.get(DatabaseService).pool, { secret: config.shareTokenSecret });
  }

  const doc = new DocumentBuilder()
    .setTitle('Compartición segura de documentos')
    .setDescription(
      'Compartición de documentos con auditoría. Autenticación: header X-API-Key.',
    )
    .setVersion('1.0')
    .addApiKey({ type: 'apiKey', name: 'X-API-Key', in: 'header' }, 'api-key')
    .build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, doc));
  return app;
}
