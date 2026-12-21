import { BadRequestException } from '@nestjs/common';
import { crc32, inflateRawSync } from 'node:zlib';
import { inspectZip } from './archive';

// Decode in memory only. Paths are validated before callers use any file.
export function readZipFiles(zip: Buffer): Map<string, Buffer> {
  inspectZip(zip);
  const fail = (): never => { throw new BadRequestException('Invalid or unsafe ZIP archive'); };
  let end = zip.length - 22;
  while (end >= Math.max(0, zip.length - 65557) &&
    !(zip.readUInt32LE(end) === 0x06054b50 && end + 22 + zip.readUInt16LE(end + 20) === zip.length)) end--;
  if (end < 0) return fail();
  let offset = zip.readUInt32LE(end + 16), total = 0;
  const files = new Map<string, Buffer>(), names = new Set<string>();
  for (let i = 0; i < zip.readUInt16LE(end + 10); i++) {
    const length = zip.readUInt32LE(offset + 24), compressed = zip.readUInt32LE(offset + 20);
    const method = zip.readUInt16LE(offset + 10), checksum = zip.readUInt32LE(offset + 16);
    const size = zip.readUInt16LE(offset + 28), extra = zip.readUInt16LE(offset + 30), comment = zip.readUInt16LE(offset + 32);
    const local = zip.readUInt32LE(offset + 42);
    const name = zip.subarray(offset + 46, offset + 46 + size).toString('utf8').replace(/\\/g, '/');
    const directory = name.endsWith('/');
    const path = directory ? name.slice(0, -1) : name;
    if (!path || !/^[a-zA-Z0-9_./-]+$/.test(path) || path.split('/').some(p => !p || p === '.' || p === '..') ||
        names.has(path.toLowerCase()) || ![0, 8].includes(method) || length > 8 * 1024 * 1024 || (directory && length !== 0)) return fail();
    names.add(path.toLowerCase()); total += length;
    if (total > 32 * 1024 * 1024) return fail();
    if (zip.readUInt16LE(local + 8) !== method || zip.readUInt16LE(local + 6) !== zip.readUInt16LE(offset + 8)) return fail();
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    let data: Buffer;
    try { data = method === 0 ? zip.subarray(start, start + compressed) : inflateRawSync(zip.subarray(start, start + compressed), { maxOutputLength: Math.max(1, length) }); }
    catch { return fail(); }
    if (data.length !== length || crc32(data) !== checksum) return fail();
    if (!directory) files.set(path, data);
    offset += 46 + size + extra + comment;
  }
  return files;
}
