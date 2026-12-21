import { BadRequestException, Body, Controller, Get, Header, Param, Post, Query, Req, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import { HubRequest, IdentityGuard } from './auth';
import { ModulesService } from './modules.service';

class UploadDto {
  @IsString() @MinLength(1) @MaxLength(120) name!: string;
  @IsString() @MaxLength(2000) description!: string;
  @IsString() @MinLength(1) @MaxLength(80) version!: string;
  @IsIn(['public', 'private']) visibility!: string;
}
class ThreadDto {
  @IsString() @MinLength(1) @MaxLength(160) title!: string;
  @IsString() @MinLength(1) @MaxLength(10000) body!: string;
}
class ReplyDto {
  @IsString() @MinLength(1) @MaxLength(10000) body!: string;
}
@Controller('modules')
@UseGuards(IdentityGuard)
export class ModulesController {
  constructor(private readonly modules: ModulesService) {}
  @Get() list(@Req() req: HubRequest) { return this.modules.list(req.hubUser.id); }
  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 8 * 1024 * 1024, files: 1, fields: 4, fieldSize: 8192 } }))
  upload(@Req() req: HubRequest, @Body() dto: UploadDto, @UploadedFile() file?: Express.Multer.File) {
    return this.modules.upload(req.hubUser.id, dto, file);
  }
  @Get(':id') detail(@Req() req: HubRequest, @Param('id') id: string) { return this.modules.detail(req.hubUser.id, id); }
  @Get(':id/source') @Header('Cache-Control', 'private, no-store')
  async source(@Req() req: HubRequest, @Param('id') id: string) {
    const data = await this.modules.source(req.hubUser.id, id);
    return new StreamableFile(data, { type: 'application/zip', disposition: 'attachment; filename="module.zip"' });
  }
  @Get(':id/code') @Header('Cache-Control', 'private, no-store')
  code(@Req() req: HubRequest, @Param('id') id: string, @Query('path') path?: string) {
    if (path !== undefined && (typeof path !== 'string' || !path || path.length > 2048)) {
      throw new BadRequestException('Invalid source file path');
    }
    return this.modules.browse(req.hubUser.id, id, path);
  }
  @Get(':id/threads') threads(@Req() req: HubRequest, @Param('id') id: string) { return this.modules.threads(req.hubUser.id, id); }
  @Post(':id/threads') thread(@Req() req: HubRequest, @Param('id') id: string, @Body() dto: ThreadDto) {
    return this.modules.thread(req.hubUser.id, id, dto);
  }
  @Post(':id/threads/:threadId/replies')
  reply(@Req() req: HubRequest, @Param('id') id: string, @Param('threadId') threadId: string, @Body() dto: ReplyDto) {
    return this.modules.reply(req.hubUser.id, id, threadId, dto.body);
  }
}
