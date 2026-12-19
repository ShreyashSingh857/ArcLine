import { Module, OnModuleInit } from '@nestjs/common';
import { Database, DatabaseModule } from './database';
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
export class HubModule implements OnModuleInit {
  constructor(private readonly db: Database) {}
  async onModuleInit() {
    // Local Compose uses production builds; seeding requires explicit opt-in.
    if (process.env.DEMO_SEED_ENABLED !== 'true') return;
    for (const [id, name, description] of [
      ['demo-rest-api', 'REST API starter', 'Example REST API module metadata.'],
      ['demo-postgresql', 'PostgreSQL storage', 'Example relational storage module metadata.'],
      ['demo-auth', 'JWT authentication', 'Example authentication module metadata.'],
    ]) {
      await this.db.module.upsert({
        where: { id }, update: {},
        create: { id, name, description, versionId: id + '-v1', version: '1.0.0', visibility: 'public', ownerId: 'system', isDemo: true },
      });
    }
  }
}
