import { Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { AccessGuard } from '../auth/access.guard';
import { BuildsService } from './builds.service';

@Controller('projects')
@UseGuards(AccessGuard)
export class BuildsController {
  constructor(private readonly builds: BuildsService) {}

  @Post(':id/generation-preview')
  preview(@Req() req: { user: { id: string } }, @Param('id') id: string) {
    return this.builds.preview(req.user.id, id);
  }

  @Post(':id/builds')
  create(@Req() req: { user: { id: string } }, @Param('id') id: string) {
    return this.builds.create(req.user.id, id);
  }

  @Get(':id/builds/:buildId')
  status(@Req() req: { user: { id: string } }, @Param('id') id: string, @Param('buildId') buildId: string) {
    return this.builds.status(req.user.id, id, buildId);
  }
}
