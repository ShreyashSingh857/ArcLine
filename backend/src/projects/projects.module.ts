import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ProjectsController } from './projects.controller';
import { ProjectsService } from './projects.service';
import { HubClient } from '../registry/hub-client';
import { BlueprintCompatibilityService } from './blueprint-compatibility.service';

@Module({ imports: [AuthModule], controllers: [ProjectsController],
  providers: [ProjectsService, BlueprintCompatibilityService, HubClient], exports: [ProjectsService] })
export class ProjectsModule {}
