import { Body, Controller, Delete, Get, HttpCode, Patch, Put, Req, Res, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { IsString, MaxLength, ValidateIf } from 'class-validator';
import { Request, Response } from 'express';
import { AccessGuard } from '../auth/access.guard';
import { ProfileService } from './profile.service';

class UpdateProfile {
  @ValidateIf((_object, value) => value !== undefined) @IsString() @MaxLength(80) displayName?: string;
  @ValidateIf((_object, value) => value !== undefined) @IsString() @MaxLength(300) bio?: string;
}
type AuthenticatedRequest = Request & { user: { id: string; email: string } };

@Controller('profile')
@UseGuards(AccessGuard)
export class ProfileController {
  constructor(private readonly profiles: ProfileService) {}

  @Get()
  get(@Req() req: AuthenticatedRequest) { return this.profiles.get(req.user.id); }

  @Patch()
  update(@Req() req: AuthenticatedRequest, @Body() input: UpdateProfile) {
    return this.profiles.update(req.user.id, input);
  }

  @Put('avatar')
  @UseInterceptors(FileInterceptor('avatar', { limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 0 } }))
  upload(@Req() req: AuthenticatedRequest, @UploadedFile() file?: { buffer: Buffer }) {
    return this.profiles.upload(req.user.id, file?.buffer);
  }

  @Get('avatar')
  async avatar(@Req() req: AuthenticatedRequest, @Res({ passthrough: true }) res: Response) {
    const data = await this.profiles.avatar(req.user.id);
    res.set({ 'Content-Type': 'image/webp', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    return new StreamableFile(data);
  }

  @Delete('avatar') @HttpCode(200)
  remove(@Req() req: AuthenticatedRequest) { return this.profiles.remove(req.user.id); }
}
