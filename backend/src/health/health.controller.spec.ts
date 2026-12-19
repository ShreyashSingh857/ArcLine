import { HttpException } from '@nestjs/common';
import { HealthController } from './health.controller';

describe('backend health', () => {
  const query = jest.fn();
  const controller = new HealthController({ $queryRaw: query } as never);
  beforeEach(() => query.mockReset());
  it('reports liveness without querying dependencies', () => {
    expect(controller.live()).toEqual({ status: 'ok' });
    expect(query).not.toHaveBeenCalled();
  });
  it('reports readiness when the database responds', async () => {
    query.mockResolvedValue([1]);
    await expect(controller.ready()).resolves.toEqual({ status: 'ok' });
  });
  it('returns a generic 503 on failure', async () => {
    query.mockRejectedValue(new Error('private database details'));
    await expect(controller.ready()).rejects.toMatchObject({ status: 503 });
    await expect(controller.ready()).rejects.toBeInstanceOf(HttpException);
  });
});
