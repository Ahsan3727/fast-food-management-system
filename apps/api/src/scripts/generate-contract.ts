import 'reflect-metadata';
import fs from 'node:fs';
import path from 'node:path';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from '../app.module';

/**
 * Generates `contracts/openapi.json` directly from NestJS decorators & DTOs (`WP-13`).
 * Uses lazy Mongoose connection so schema/route reflection needs zero running database binaries.
 */
async function generate() {
  process.env.OPENAPI_GENERATE = '1';
  process.env.MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/fastfood-openapi';
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'contract-gen-jwt-secret-minimum-48-chars-long-ok!!';
  process.env.JWT_REFRESH_SECRET = 'contract-gen-refresh-secret-minimum-48-chars-ok!!';

  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('v1');

  const config = new DocumentBuilder()
    .setTitle('FastFood Platform API')
    .setDescription('Authoritative OpenAPI specification for Customer, Rider, and Admin clients')
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
  const outDir = path.resolve(__dirname, '../../../../contracts');
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, 'openapi.json');
  fs.writeFileSync(outFile, JSON.stringify(document, null, 2) + '\n', 'utf8');

  await app.close();
  console.log(`Generated ${outFile} (${Object.keys(document.paths ?? {}).length} paths)`);
}

generate()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
