import 'reflect-metadata';
import 'dotenv/config';
import { ConsoleLogger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { requestLogging } from './request-logging';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { logger: new ConsoleLogger({ json: true }) });
  app.use(requestLogging('arcline-backend'));
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableCors({ origin: process.env.DASHBOARD_ORIGIN || 'http://localhost:14300', credentials: true });
  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT || 3001));
}
void bootstrap();
