import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { crc32 } from 'node:zlib';

// Run against an isolated local deployment. This creates test accounts and modules.
const base = process.env.ARCLINE_TEST_URL || 'http://localhost:14300';

function sampleZip() {
  const name = Buffer.from('README.txt');
  const data = Buffer.from('ArcLine ModuleHub smoke test');
  const checksum = crc32(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt32LE(checksum, 14);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26);
  const entry = Buffer.concat([local, name, data]);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt32LE(checksum, 16);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(name.length, 28);
  const directory = Buffer.concat([central, name]);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(entry.length, 16);
  return Buffer.concat([entry, directory, end]);
}

async function request(path, { token, method = 'GET', json, body, status = 200 } = {}) {
  const headers = { Origin: base };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
  const response = await fetch(base + path, { method, headers, body });
  assert.equal(response.status, status, method + ' ' + path);
  return response;
}

async function account() {
  const credentials = { email: 'hub-smoke-' + randomUUID() + '@example.invalid', password: randomBytes(24).toString('hex') };
  await request('/api/auth/register', { method: 'POST', json: credentials, status: 201 });
  const login = await request('/api/auth/login', { method: 'POST', json: credentials });
  return (await login.json()).accessToken;
}

const owner = await account();
const other = await account();
const zip = sampleZip();
async function upload(visibility) {
  const form = new FormData();
  for (const [key, value] of Object.entries({ name: 'Smoke ' + visibility, description: 'Local test', version: '1.0.0', visibility })) form.set(key, value);
  form.set('file', new Blob([zip], { type: 'application/zip' }), 'module.zip');
  return (await request('/hub-api/modules', { token: owner, method: 'POST', body: form, status: 201 })).json();
}
await request('/hub-api/modules', { status: 401 });
const published = await upload('public');
const privateModule = await upload('private');
const visible = await (await request('/hub-api/modules', { token: other })).json();
assert(visible.some(item => item.id === published.id));
assert(!visible.some(item => item.id === privateModule.id));
for (const suffix of ['', '/source', '/threads']) {
  await request('/hub-api/modules/' + privateModule.id + suffix, { token: other, status: 404 });
}
await request('/hub-api/modules/' + privateModule.id + '/threads', { token: other, method: 'POST', json: { title: 'Denied', body: 'Denied' }, status: 404 });
const downloaded = await request('/hub-api/modules/' + published.id + '/source', { token: other });
assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), zip);
const thread = await (await request('/hub-api/modules/' + published.id + '/threads', {
  token: other, method: 'POST', json: { title: 'Smoke thread', body: 'Hello' }, status: 201,
})).json();
await request('/hub-api/modules/' + published.id + '/threads/' + thread.id + '/replies', {
  token: owner, method: 'POST', json: { body: 'Reply' }, status: 201,
});
const threads = await (await request('/hub-api/modules/' + published.id + '/threads', { token: owner })).json();
assert(threads.find(item => item.id === thread.id)?.replies.length);
console.log('ModuleHub authentication, visibility, storage and discussions passed.');
