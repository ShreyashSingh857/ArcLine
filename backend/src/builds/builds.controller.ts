import { Controller, Param, Post, Req, UseGuards } from '@nestjs/common';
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
}
