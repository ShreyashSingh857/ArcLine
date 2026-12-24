import 'dotenv/config';
import { PrismaService } from '../prisma.service';
import { generateBuildFiles } from './build-files';
import { generateModuleBuild, isModuleBuild } from './module-build';

function withoutCredentials(snapshot: unknown) {
  if (!isModuleBuild(snapshot)) return undefined;
  const { sealed: _sealed, ...safe } = snapshot;
  return safe as never;
}

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function main() {
  const db = new PrismaService();
  let stopping = false;
  process.on('SIGINT', () => { stopping = true; });
  process.on('SIGTERM', () => { stopping = true; });
  await db.$connect();
  try {
    while (!stopping) {
      // A terminated worker cannot resume an in-flight Docker operation.
      const cutoff = new Date(Date.now() - 180000);
      const interrupted = await db.build.findMany({ where: { status: 'running', updatedAt: { lt: cutoff } },
        select: { id: true, snapshot: true } });
      for (const job of interrupted) {
        await db.build.updateMany({ where: { id: job.id, status: 'running', updatedAt: { lt: cutoff } },
          data: { status: 'failed', error: 'Local worker interrupted; start a new build',
            ...(isModuleBuild(job.snapshot) ? { snapshot: withoutCredentials(job.snapshot) } : {}) } });
      }
      const candidate = await db.build.findFirst({ where: { status: 'pending' }, orderBy: { createdAt: 'asc' } });
      if (!candidate) { await pause(1000); continue; }
      const claim = await db.build.updateMany({ where: { id: candidate.id, status: 'pending' }, data: { status: 'running' } });
      if (!claim.count) continue;
      // Model requests and isolated Docker builds can take several minutes.
      const heartbeat = setInterval(() => {
        void db.build.updateMany({ where: { id: candidate.id, status: 'running' }, data: { updatedAt: new Date() } }).catch(() => undefined);
      }, 30000);
      try {
        if (candidate.snapshot && typeof candidate.snapshot === 'object' &&
            !Array.isArray(candidate.snapshot) && candidate.snapshot.kind === 'ecommerce-node-v1') {
          throw new Error('Retired build format');
        }
        const result = isModuleBuild(candidate.snapshot) ? await generateModuleBuild(candidate.snapshot) : {
          files: await generateBuildFiles(candidate.snapshot), attempts: 1,
        };
        await db.build.updateMany({ where: { id: candidate.id, status: 'running' }, data: { status: 'completed',
          ...(isModuleBuild(candidate.snapshot) ? { snapshot: withoutCredentials(candidate.snapshot) } : {}),
          result: { files: result.files.map(({ path, content }) => ({ path, content })), attempts: result.attempts } } });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        process.stderr.write(JSON.stringify({ event:'build-failed', buildId:candidate.id,
          diagnostic:message.replace(/Bearer\s+\S+/gi, 'Bearer [redacted]').slice(0, 3000) }) + '\n');
        // Do not expose Docker output, host paths or connection details to users.
        const safeError = /^Build failed after ([1-5]) attempt\(s\)/.exec(message);
        await db.build.updateMany({ where: { id: candidate.id, status: 'running' },
          data: { status: 'failed', error: safeError ? 'Isolated build failed after ' + safeError[1] + ' attempt(s). Review module contracts and adapter checks.' :
            'Local build failed; check module compatibility, AI configuration and isolated build requirements',
            ...(isModuleBuild(candidate.snapshot) ? { snapshot: withoutCredentials(candidate.snapshot) } : {}) } });
      } finally { clearInterval(heartbeat); }
    }
  } finally { await db.$disconnect(); }
}
void main().catch(() => { process.stderr.write('Local build worker stopped unexpectedly\n'); process.exitCode = 1; });

