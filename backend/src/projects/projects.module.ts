import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ProjectsController } from './projects.controller';
import { ProjectsService } from './projects.service';
import { CompositionController } from '../composition/composition.controller';
import { CompositionService } from '../composition/composition.service';
import { HubClient } from '../registry/hub-client';
import { BlueprintCompatibilityService } from './blueprint-compatibility.service';

@Module({ imports: [AuthModule], controllers: [ProjectsController, CompositionController],
  providers: [ProjectsService, CompositionService, BlueprintCompatibilityService, HubClient], exports: [ProjectsService] })
export class ProjectsModule {}
