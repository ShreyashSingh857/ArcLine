import { Module } from '@nestjs/common';
import { DatabaseModule } from './database.module';
import { AuthModule } from './auth/auth.module';
import { ProjectsModule } from './projects/projects.module';
import { HealthController } from './health/health.controller';
import { BuildsModule } from './builds/builds.module';
import { ProfileModule } from './profile/profile.module';

@Module({ imports: [DatabaseModule, AuthModule, ProjectsModule, BuildsModule, ProfileModule], controllers: [HealthController] })
export class AppModule {}
