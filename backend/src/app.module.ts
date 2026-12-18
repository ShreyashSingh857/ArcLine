import { Module } from '@nestjs/common';
import { DatabaseModule } from './database.module';
import { AuthModule } from './auth/auth.module';
import { ProjectsModule } from './projects/projects.module';

@Module({ imports: [DatabaseModule, AuthModule, ProjectsModule] })
export class AppModule {}
