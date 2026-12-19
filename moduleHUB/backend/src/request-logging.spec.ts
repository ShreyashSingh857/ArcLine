import { requestLogging } from './request-logging';

describe('structured request logging', () => {
  afterEach(() => jest.restoreAllMocks());

  function finishRequest(path: string, status: number) {
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    let finish = () => {};
    const response = { statusCode: status, setHeader: jest.fn(), on: (_event: string, callback: () => void) => { finish = callback; } };
    const request = { method: 'GET', route: { path }, headers: {}, url: '/private?token=secret' };
    requestLogging('arcline-modulehub')(request as never, response as never, () => {});
    finish();
    return log;
  }

  it('logs route templates without request data', () => {
    const log = finishRequest('/api/modules/:id', 200);
    const event = JSON.parse(log.mock.calls[0][0] as string);
    expect(event.route).toBe('/api/modules/:id');
    expect(JSON.stringify(event)).not.toContain('secret');
  });

  it('omits successful health probes and records failures', () => {
    expect(finishRequest('/api/health/ready', 200)).not.toHaveBeenCalled();
    jest.restoreAllMocks();
    expect(finishRequest('/api/health/ready', 503)).toHaveBeenCalled();
  });
});
