import { Body, Controller, ForbiddenException, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { AccessGuard } from './access.guard';

class Credentials {
  @IsEmail() @MaxLength(254) email!: string;
  @IsString() @MinLength(12) @MaxLength(128) password!: string;
}

const cookieName = 'arcline_refresh';
const options = () => ({
  httpOnly: true, secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict' as const, path: '/api/auth',
});
function readCookie(req: Request): string {
  const part = (req.headers.cookie ?? '').split(';').map(x => x.trim()).find(x => x.startsWith(cookieName + '='));
  return part?.slice(cookieName.length + 1) ?? '';
}
function checkOrigin(req: Request) {
  const allowed = process.env.DASHBOARD_ORIGIN;
  if (!allowed || req.headers.origin !== allowed) throw new ForbiddenException('Untrusted origin');
}

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}
  @Post('register')
  register(@Body() input: Credentials, @Req() req: Request) {
    checkOrigin(req);
    return this.auth.register(input.email, input.password);
  }
  @Post('login') @HttpCode(200)
  async login(@Body() input: Credentials, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    checkOrigin(req);
    const result = await this.auth.login(input.email, input.password);
    res.cookie(cookieName, result.cookie, { ...options(), maxAge: 7 * 24 * 60 * 60 * 1000 });
    return result.body;
  }
  @Post('refresh') @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    checkOrigin(req);
    const result = await this.auth.refresh(readCookie(req));
    res.cookie(cookieName, result.cookie, { ...options(), maxAge: 7 * 24 * 60 * 60 * 1000 });
    return result.body;
  }
  @Post('logout') @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    checkOrigin(req);
    await this.auth.logout(readCookie(req));
    res.clearCookie(cookieName, options());
    return { ok: true };
  }
  @Get('me') @UseGuards(AccessGuard)
  me(@Req() req: Request & { user: { id: string; email: string } }) { return req.user; }
}
