// Administrative maintenance command. Default is a read-only preview.
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { S3Client, DeleteObjectCommand } from '@aws-sdk/client-s3';

const { DATABASE_URL, S3_ENDPOINT, S3_ACCESS_KEY, S3_SECRET_KEY, S3_BUCKET } = process.env;
if (!DATABASE_URL || !S3_ENDPOINT || !S3_ACCESS_KEY || !S3_SECRET_KEY || S3_BUCKET !== 'modulehub-modules')
  throw new Error('Explicit ModuleHub database and scoped modulehub-modules storage configuration required');
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL }) });
const storage = new S3Client({ endpoint: S3_ENDPOINT, region: process.env.S3_REGION || 'us-east-1',
  forcePathStyle: true, credentials: { accessKeyId: S3_ACCESS_KEY, secretAccessKey: S3_SECRET_KEY } });
try {
  const count = await db.module.count();
  console.log('Module records:', count);
  if (process.argv.includes('--execute')) {
    if (process.env.CONFIRM_MODULEHUB_PURGE !== 'delete-modulehub-catalog') throw new Error('Explicit purge confirmation required');
    await db.$transaction(async tx => {
      // Prevent concurrent publication while enumerating and deleting referenced objects.
      await tx.$executeRawUnsafe('LOCK TABLE "Module" IN EXCLUSIVE MODE');
      const modules = await tx.module.findMany({ select: { objectKey: true } });
      const keys = [...new Set(modules.flatMap(m => m.objectKey ? [m.objectKey] : []))];
      if (keys.some(k => !/^modules\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.zip$/i.test(k)))
        throw new Error('Unexpected object key; manual review required');
      for (const Key of keys) await storage.send(new DeleteObjectCommand({ Bucket: S3_BUCKET, Key }));
      const deleted = await tx.module.deleteMany();
      console.log('Deleted module records:', deleted.count, 'referenced archives:', keys.length);
    }, { timeout: 120000, maxWait: 10000 });
  }
} finally { storage.destroy(); await db.$disconnect(); }
