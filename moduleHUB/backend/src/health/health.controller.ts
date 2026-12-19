import { Controller, Get, HttpException, HttpStatus } from '@nestjs/common';
import { Database } from '../database';
import { Storage } from '../storage';

@Controller('health')
export class HealthController {
  constructor(private readonly db: Database, private readonly storage: Storage) {}

  @Get('live')
  live() { return { status: 'ok' }; }

  @Get('ready')
  async ready() {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        Promise.all([this.db.$queryRaw`SELECT 1`, this.storage.checkBucket()]),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Timeout')), 1500); }),
      ]);
      return { status: 'ok' };
    } catch {
      throw new HttpException({ status: 'unavailable' }, HttpStatus.SERVICE_UNAVAILABLE);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
