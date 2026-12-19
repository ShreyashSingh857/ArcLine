import 'reflect-metadata';
import 'dotenv/config';
import { ConsoleLogger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { requestLogging } from './request-logging';
import { HubModule } from './module';

async function bootstrap() {
  const app = await NestFactory.create(HubModule, { logger: new ConsoleLogger({ json: true }) });
  app.use(requestLogging('arcline-modulehub'));
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT || 3002));
}
void bootstrap();
