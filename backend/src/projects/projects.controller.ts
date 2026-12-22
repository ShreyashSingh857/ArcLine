import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';
import { AccessGuard } from '../auth/access.guard';
import { CreateProjectDto, SaveBlueprintDto, UpdateProjectDto } from './project.dto';
import { ProjectsService } from './projects.service';
import { BlueprintCompatibilityService } from './blueprint-compatibility.service';

type AuthRequest = { user: { id: string; email: string }; headers: { authorization?: string } };

@Controller('projects')
@UseGuards(AccessGuard)
export class ProjectsController {
  constructor(private readonly projects: ProjectsService, private readonly compatibility: BlueprintCompatibilityService) {}
  @Get() list(@Req() req: AuthRequest) { return this.projects.list(req.user.id); }
  @Post() create(@Req() req: AuthRequest, @Body() dto: CreateProjectDto) { return this.projects.create(req.user.id, dto); }
  @Get(':id') get(@Req() req: AuthRequest, @Param('id') id: string) { return this.projects.get(req.user.id, id); }
  @Patch(':id') update(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: UpdateProjectDto) { return this.projects.update(req.user.id, id, dto); }
  @Delete(':id') remove(@Req() req: AuthRequest, @Param('id') id: string) { return this.projects.remove(req.user.id, id); }
  @Get(':id/data-model') dataModel(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.projects.dataModel(req.user.id, id);
  }
  @Put(':id/data-model') saveDataModel(@Req() req: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.projects.saveDataModel(req.user.id, id, body);
  }
  @Get(':id/blueprint') blueprint(@Req() req: AuthRequest, @Param('id') id: string) { return this.projects.blueprint(req.user.id, id); }
  @Get(':id/blueprint/compatibility') check(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.compatibility.check(req.user.id, id, req.headers.authorization ?? '');
  }
  @Put(':id/blueprint') save(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: SaveBlueprintDto) {
    return this.projects.saveBlueprint(req.user.id, id, dto);
  }
}
