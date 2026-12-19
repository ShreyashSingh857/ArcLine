import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

let pending = 0;

export function requestLogging(service: string) {
  const destination = process.env.LOG_COLLECTOR_URL;
  const token = process.env.LOG_COLLECTOR_TOKEN;
  return (req: Request, res: Response, next: NextFunction) => {
    const supplied = req.headers['x-request-id'];
    const requestId = typeof supplied === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(supplied) ? supplied : randomUUID();
    const start = Date.now();
    res.setHeader('X-Request-Id', requestId);
    res.on('finish', () => {
      // Route templates avoid recording identifiers, query strings or credentials.
      const route = typeof req.route?.path === 'string' ? req.route.path : 'unmatched';
      if (route.startsWith('/api/health/') && res.statusCode < 400) return;
      const event = { timestamp: new Date().toISOString(), level: res.statusCode >= 500 ? 'error' : 'info',
        service, requestId, method: req.method, route, status: res.statusCode, durationMs: Date.now() - start };
      console.log(JSON.stringify(event));
      // Collection is best effort and never delays a response.
      if (destination && token && pending < 32) {
        pending++;
        void fetch(destination, { method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
        body: JSON.stringify(event), signal: AbortSignal.timeout(1000),
      }).then(response => { if (!response.ok) throw new Error('Collector rejected event'); })
        .catch(() => { /* stdout remains available when collection is down */ })
        .finally(() => { pending--; });
      }
    });
    next();
  };
}
