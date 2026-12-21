import 'dotenv/config';
import { PrismaService } from '../prisma.service';
import { isConcreteSnapshot, generateConcreteFiles } from './concrete-bundle';
import { generateBuildFiles } from './build-files';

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
      await db.build.updateMany({ where: { status: 'running', updatedAt: { lt: new Date(Date.now() - 180000) } },
        data: { status: 'failed', error: 'Local worker interrupted; start a new build' } });
      const candidate = await db.build.findFirst({ where: { status: 'pending' }, orderBy: { createdAt: 'asc' } });
      if (!candidate) { await pause(1000); continue; }
      const claim = await db.build.updateMany({ where: { id: candidate.id, status: 'pending' }, data: { status: 'running' } });
      if (!claim.count) continue;
      try {
        const files = isConcreteSnapshot(candidate.snapshot)
          ? await generateConcreteFiles(candidate.snapshot) : await generateBuildFiles(candidate.snapshot);
        await db.build.updateMany({ where: { id: candidate.id, status: 'running' }, data: { status: 'completed', result: { files: files.map(({ path, content }) => ({ path, content })) } } });
      } catch {
        // Do not expose Docker output, host paths or connection details to users.
        await db.build.updateMany({ where: { id: candidate.id, status: 'running' },
          data: { status: 'failed', error: 'Local build failed; check the runner image, pinned bundle and worker configuration' } });
      }
    }
  } finally { await db.$disconnect(); }
}
void main().catch(() => { process.stderr.write('Local build worker stopped unexpectedly\n'); process.exitCode = 1; });

