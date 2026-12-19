import { createServer } from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const digest = value => createHash('sha256').update(value).digest();
export function validEvent(e) {
  return e && typeof e === 'object' && !Array.isArray(e) &&
    Object.keys(e).every(k => ['timestamp','level','service','requestId','method','route','status','durationMs'].includes(k)) &&
    typeof e.timestamp === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(e.timestamp) &&
    ['info','error'].includes(e.level) && ['arcline-backend','arcline-modulehub'].includes(e.service) &&
    typeof e.requestId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(e.requestId) &&
    ['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS'].includes(e.method) &&
    typeof e.route === 'string' && /^(unmatched|\/[a-zA-Z0-9_:/.-]{0,199})$/.test(e.route) &&
    Number.isInteger(e.status) && e.status >= 100 && e.status <= 599 &&
    Number.isFinite(e.durationMs) && e.durationMs >= 0 && e.durationMs < 86400000;
}

export function createCollector(token, write = line => console.log(line)) {
  if (!token || token.length < 32) throw new Error('LOG_COLLECTOR_TOKEN must have at least 32 characters');
  const expected = digest('Bearer ' + token);
  return createServer((req, res) => {
    if (req.method !== 'POST' || req.url !== '/events') { res.writeHead(404).end(); return; }
    if (!timingSafeEqual(expected, digest(req.headers.authorization || ''))) { res.writeHead(401).end(); return; }
    if (req.headers['content-type'] !== 'application/json') { res.writeHead(415).end(); return; }
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > 4096) { res.writeHead(413).end(); req.destroy(); }
      else chunks.push(chunk);
    });
    req.on('end', () => {
      if (res.writableEnded) return;
      try {
        const event = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!validEvent(event)) { res.writeHead(400).end(); return; }
        write(JSON.stringify(event));
        res.writeHead(202).end();
      } catch { res.writeHead(400).end(); }
    });
    req.on('error', () => {});
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = createCollector(process.env.LOG_COLLECTOR_TOKEN);
  server.requestTimeout = 5000;
  server.headersTimeout = 5000;
  server.listen(3100, '0.0.0.0');
}
