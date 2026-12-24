import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { AccessGuard } from '../auth/access.guard';
import { ConcreteBuildService } from './concrete-build.service';
import { BuildsService } from './builds.service';
import { ModuleBuildService } from './module-build.service';
import { BlueprintBuildService } from './blueprint-build.service';
import type { Request } from 'express';

@Controller('projects')
@UseGuards(AccessGuard)
export class BuildsController {
  constructor(private readonly builds: BuildsService, private readonly concrete: ConcreteBuildService,
    private readonly modules: ModuleBuildService, private readonly blueprint: BlueprintBuildService) {}

  @Post(':id/builds/blueprint')
  blueprintBuild(@Req() req: Request & { user: { id: string } }, @Param('id') id: string, @Body() body: unknown) {
    return this.blueprint.create(req.user.id, id, body, req.headers.authorization ?? '');
  }

  @Post(':id/module-builds')
  moduleBuild(@Req() req: Request & { user: { id: string } }, @Param('id') id: string, @Body() body: unknown) {
    return this.modules.create(req.user.id, id, body, req.headers.authorization ?? '');
  }

  @Get(':id/concrete-profile')
  concreteProfile(@Req() req: { user: { id: string } }, @Param('id') id: string) {
    return this.concrete.profile(req.user.id, id);
  }

  @Post(':id/concrete-builds')
  concreteBuild(@Req() req: { user: { id: string } }, @Param('id') id: string, @Body() body: unknown) {
    return this.concrete.create(req.user.id, id, body);
  }

  @Post(':id/generation-preview')
  preview(@Req() req: { user: { id: string } }, @Param('id') id: string) {
    return this.builds.preview(req.user.id, id);
  }

  @Post(':id/builds')
  create(@Req() req: { user: { id: string } }, @Param('id') id: string) {
    return this.builds.create(req.user.id, id);
  }

  @Get(':id/builds')
  list(@Req() req: { user: { id: string } }, @Param('id') id: string) {
    return this.builds.list(req.user.id, id);
  }

  @Get(':id/builds/:buildId')
  status(@Req() req: { user: { id: string } }, @Param('id') id: string, @Param('buildId') buildId: string) {
    return this.builds.status(req.user.id, id, buildId);
  }
}
