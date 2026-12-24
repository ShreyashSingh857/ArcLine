import test from 'node:test';
import assert from 'node:assert/strict';
import { moduleZip } from '../lib/module-zip.ts';

test('module ZIP includes local entries and matching central directory', async () => {
  const bytes = Buffer.from(await moduleZip({ 'arc-module.json': '{}', 'src/index.mjs': 'export {};' }).arrayBuffer());
  assert.equal(bytes.readUInt32LE(0), 0x04034b50);
  const end = bytes.length - 22;
  assert.equal(bytes.readUInt32LE(end), 0x06054b50);
  assert.equal(bytes.readUInt16LE(end + 10), 2);
  const central = bytes.readUInt32LE(end + 16);
  assert.equal(bytes.readUInt32LE(central), 0x02014b50);
  assert.equal(bytes.readUInt32LE(central + 16), bytes.readUInt32LE(14));
  assert.ok(bytes.includes(Buffer.from('src/index.mjs')));
});
