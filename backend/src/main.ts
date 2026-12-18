import 'reflect-metadata';
import 'dotenv/config';
import { ConsoleLogger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { logger: new ConsoleLogger({ json: true }) });
  app.use((req: Request, res: Response, next: NextFunction) => {
    const requestId = randomUUID();
    const start = Date.now();
    res.setHeader('X-Request-Id', requestId);
    res.on('finish', () => {
      // Omit query strings, headers and bodies to avoid recording credentials.
      console.log(JSON.stringify({
        timestamp: new Date().toISOString(), level: 'info', service: 'arcline-backend',
        requestId, method: req.method, path: req.path, status: res.statusCode, durationMs: Date.now() - start,
      }));
    });
    next();
  });
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableCors({ origin: process.env.DASHBOARD_ORIGIN || 'http://localhost:3000', credentials: true });
  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT || 3001));
}
void bootstrap();
