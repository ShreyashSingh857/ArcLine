import test from 'node:test';
import assert from 'node:assert/strict';
import { createCollector, validEvent } from './collector.mjs';

const event = { timestamp: new Date().toISOString(), level: 'info', service: 'arcline-backend',
  requestId: '00000000-0000-0000-0000-000000000001', method: 'GET', route: '/projects/:id', status: 200, durationMs: 5 };

test('rejects extra fields and raw query strings', () => {
  assert.equal(validEvent(event), true);
  assert.equal(validEvent({ ...event, password: 'secret' }), false);
  assert.equal(validEvent({ ...event, route: '/projects?token=secret' }), false);
  assert.throws(() => createCollector('short'));
});
test('authenticates and collects validated events', async () => {
  const lines = [];
  const token = 'x'.repeat(32);
  const server = createCollector(token, line => lines.push(line));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/events';
  const send = (authorization, body) => fetch(url, { method: 'POST', headers: { authorization, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  try {
    assert.equal((await send('Bearer wrong', event)).status, 401);
    assert.equal((await send('Bearer ' + token, { ...event, token: 'secret' })).status, 400);
    assert.equal((await send('Bearer ' + token, event)).status, 202);
    assert.deepEqual(lines.map(JSON.parse), [event]);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
