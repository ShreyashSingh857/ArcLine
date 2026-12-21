import { Body, Controller, Get, HttpCode, Param, Post, Put, Req, UseGuards } from '@nestjs/common';
import { AccessGuard } from '../auth/access.guard';
import { CompositionService } from './composition.service';

type AuthRequest = { user: { id: string } };

@Controller('projects/:id/composition')
@UseGuards(AccessGuard)
export class CompositionController {
  constructor(private readonly composition: CompositionService) {}
  @Get() get(@Req() req: AuthRequest, @Param('id') id: string) { return this.composition.get(req.user.id, id); }
  @Put() save(@Req() req: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.composition.save(req.user.id, id, body);
  }
  @Post('validate') @HttpCode(200)
  validate(@Req() req: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.composition.validate(req.user.id, id, body);
  }
}
