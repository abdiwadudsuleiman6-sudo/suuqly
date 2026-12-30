import 'reflect-metadata';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { UPLOADS_DIR } from './upload/upload.controller';

// Load server/.env and/or root .env before Nest bootstraps Mongoose
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bodyParser: false });

  app.enableCors({
    origin: process.env.CLIENT_URL
      ? [process.env.CLIENT_URL, 'http://localhost:5173']
      : true,
    credentials: true,
  });

  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true, limit: '5mb' }));

  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  app.use('/uploads', express.static(UPLOADS_DIR));

  app.setGlobalPrefix('api');

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Suuqly API')
    .setDescription(
      'Multi-vendor B2B & retail marketplace API for Garissa & Northern Kenya (NestJS + MongoDB + M-Pesa Daraja Escrow).'
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  const port = Number(process.env.PORT || 5000);
  await app.listen(port);
  console.log(`[Suuqly Server] NestJS + MongoDB running on http://localhost:${port}`);
  console.log(`[Suuqly Swagger] API Docs available at http://localhost:${port}/api/docs`);
}

bootstrap().catch((err) => {
  console.error('Failed to start Suuqly NestJS server:', err);
  process.exit(1);
});
