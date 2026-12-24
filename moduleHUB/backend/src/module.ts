import { Module } from '@nestjs/common';
import { DatabaseModule } from './database';
import { IdentityGuard } from './auth';
import { Storage } from './storage';
import { ModulesService } from './modules.service';
import { ModulesController } from './modules.controller';
import { HealthController } from './health/health.controller';

@Module({
  imports: [DatabaseModule],
  controllers: [ModulesController, HealthController],
  providers: [IdentityGuard, Storage, ModulesService],
})
export class HubModule {}
