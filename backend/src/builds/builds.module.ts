import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ProjectsModule } from '../projects/projects.module';
import { BuildsController } from './builds.controller';
import { BuildsService } from './builds.service';

@Module({ imports: [AuthModule, ProjectsModule], controllers: [BuildsController], providers: [BuildsService] })
export class BuildsModule {}
