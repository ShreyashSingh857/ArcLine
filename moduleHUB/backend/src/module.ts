import { Module, OnModuleInit } from '@nestjs/common';
import { Database, DatabaseModule } from './database';
import { IdentityGuard } from './auth';
import { Storage } from './storage';
import { ModulesService } from './modules.service';
import { ModulesController } from './modules.controller';
import { HealthController } from './health/health.controller';
import { demoCatalog } from './demo-catalog';

@Module({
  imports: [DatabaseModule],
  controllers: [ModulesController, HealthController],
  providers: [IdentityGuard, Storage, ModulesService],
})
export class HubModule implements OnModuleInit {
  constructor(private readonly db: Database) {}
  async onModuleInit() {
    // Local Compose uses production builds; seeding requires explicit opt-in.
    if (process.env.DEMO_SEED_ENABLED !== 'true') return;
    for (const [id, name, description] of demoCatalog) {
      await this.db.module.upsert({
        where: { id }, update: { name, description },
        create: { id, name, description, versionId: id + '-v1', version: '1.0.0', visibility: 'public', ownerId: 'system', isDemo: true },
      });
    }
  }
}
