const { readFileSync, writeFileSync } = require('node:fs');
const { spawnSync } = require('node:child_process');
const schema = readFileSync(0, 'utf8');
if (!schema || Buffer.byteLength(schema) > 1024 * 1024) process.exit(2);
writeFileSync('/tmp/schema.prisma', schema, { mode: 0o600 });
const result = spawnSync(process.execPath, [
  '/app/node_modules/prisma/build/index.js', 'migrate', 'diff',
  '--from-empty', '--to-schema', '/tmp/schema.prisma', '--script',
  '--config', '/app/prisma.config.js'
], { encoding: 'utf8', maxBuffer: 2 * 1024 * 1024, timeout: 45000,
  env: { PATH: process.env.PATH, HOME: '/tmp', CHECKPOINT_DISABLE: '1', PRISMA_HIDE_UPDATE_MESSAGE: '1' } });
if (result.error || result.status !== 0 || !result.stdout.trim()) {
  process.stderr.write('Migration generation failed\n');
  process.exit(1);
}
process.stdout.write(result.stdout);
