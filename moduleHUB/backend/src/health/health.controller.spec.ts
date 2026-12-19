import { HealthController } from './health.controller';

describe('hub health', () => {
  const query = jest.fn();
  const check = jest.fn();
  const controller = new HealthController({ $queryRaw: query } as never, { checkBucket: check } as never);
  beforeEach(() => { query.mockReset(); check.mockReset(); });
  it('reports liveness independently of dependencies', () => {
    expect(controller.live()).toEqual({ status: 'ok' });
    expect(query).not.toHaveBeenCalled();
    expect(check).not.toHaveBeenCalled();
  });
  it('requires both database and storage', async () => {
    query.mockResolvedValue([1]); check.mockResolvedValue(undefined);
    await expect(controller.ready()).resolves.toEqual({ status: 'ok' });
    check.mockRejectedValue(new Error('private storage details'));
    await expect(controller.ready()).rejects.toMatchObject({ status: 503 });
  });
});
