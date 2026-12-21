import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const MAX_OUTPUT = 2 * 1024 * 1024;

// Only a trusted, locally built runner image can be selected. No shell, mounts,
// host networking, Docker socket or platform credentials are passed to the container.
export async function initialMigration(schema: string, image = 'arcline-migration-runner:local'): Promise<string> {
  if (!/^[a-z0-9][a-z0-9._:/@-]{0,250}$/.test(image)) throw new Error('Invalid runner image');
  if (Buffer.byteLength(schema) > 1024 * 1024) throw new Error('Schema exceeds size limit');
  const name = 'arcline-migration-' + randomUUID();
  const args = ['run', '--rm', '--pull=never', '--name', name, '-i',
    '--network=none', '--read-only', '--tmpfs', '/tmp:rw,noexec,nosuid,size=64m',
    '--cap-drop=ALL', '--security-opt=no-new-privileges:true', '--user=1000:1000',
    '--memory=512m', '--cpus=1', '--pids-limit=128', image];
  try {
    return await new Promise<string>((resolve, reject) => {
      const child = spawn('docker', args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
      let bytes = 0;
      const chunks: Buffer[] = [];
      const timer = setTimeout(() => { child.kill(); reject(new Error('Migration runner timed out')); }, 60000);
      const fail = (message: string) => { clearTimeout(timer); child.kill(); reject(new Error(message)); };
      child.on('error', () => fail('Docker runner unavailable'));
      child.stdin.on('error', () => { /* A failed container may close stdin early. */ });
      child.stdout.on('data', (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > MAX_OUTPUT) return fail('Migration output exceeds limit');
        chunks.push(chunk);
      });
      child.stderr.on('data', (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > MAX_OUTPUT) fail('Migration output exceeds limit');
      });
      child.on('close', code => {
        clearTimeout(timer);
        if (code !== 0) return reject(new Error('Isolated migration generation failed'));
        const sql = Buffer.concat(chunks).toString('utf8');
        if (!sql.trim()) return reject(new Error('Empty migration output'));
        resolve(sql);
      });
      child.stdin.end(schema);
    });
  } finally {
    // A killed Docker CLI can leave its container running. Remove only our random name.
    await execute('docker', ['rm', '-f', name], { timeout: 10000, windowsHide: true }).catch(() => undefined);
  }
}
