import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AccessGuard } from './access.guard';

@Module({
  imports: [JwtModule.registerAsync({
    useFactory: () => {
      const secret = process.env.JWT_SECRET;
      if (!secret || secret.length < 32) throw new Error('JWT_SECRET must contain at least 32 characters');
      return { secret, signOptions: { expiresIn: 900, issuer: 'arcline', audience: 'arcline-api' },
        verifyOptions: { issuer: 'arcline', audience: 'arcline-api', algorithms: ['HS256' as const] } };
    },
  })],
  controllers: [AuthController],
  providers: [AuthService, AccessGuard],
  exports: [AccessGuard, JwtModule],
})
export class AuthModule {}
