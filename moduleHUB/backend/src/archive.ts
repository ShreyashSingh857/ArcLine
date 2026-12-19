import { BadRequestException } from '@nestjs/common';

// Inspect ZIP metadata without extracting untrusted entries.
export function inspectZip(file: Buffer): void {
  const fail = () => { throw new BadRequestException('Invalid or unsafe ZIP archive'); };
  if (file.length < 22) return fail();
  let end = -1;
  for (let i = file.length - 22; i >= Math.max(0, file.length - 65557); i--) {
    if (file.readUInt32LE(i) === 0x06054b50 && i + 22 + file.readUInt16LE(i + 20) === file.length) { end = i; break; }
  }
  if (end < 0) return fail();
  const count = file.readUInt16LE(end + 10);
  const size = file.readUInt32LE(end + 12);
  let offset = file.readUInt32LE(end + 16);
  if (!count || count > 2000 || file.readUInt16LE(end + 4) || file.readUInt16LE(end + 6) ||
      file.readUInt16LE(end + 8) !== count || offset + size !== end) return fail();
  const start = offset;
  let expanded = 0;
  for (let n = 0; n < count; n++) {
    if (offset + 46 > end || file.readUInt32LE(offset) !== 0x02014b50) return fail();
    const flags = file.readUInt16LE(offset + 8);
    const compressed = file.readUInt32LE(offset + 20);
    const length = file.readUInt32LE(offset + 24);
    const nameSize = file.readUInt16LE(offset + 28);
    const extraSize = file.readUInt16LE(offset + 30);
    const commentSize = file.readUInt16LE(offset + 32);
    const mode = file.readUInt32LE(offset + 38) >>> 16;
    const local = file.readUInt32LE(offset + 42);
    if (offset + 46 + nameSize + extraSize + commentSize > end || local + 30 > start ||
        file.readUInt32LE(local) !== 0x04034b50 || (flags & 1) || (mode & 0xf000) === 0xa000) return fail();
    const name = file.subarray(offset + 46, offset + 46 + nameSize).toString('utf8').replace(/\\/g, '/');
    const localNameSize = file.readUInt16LE(local + 26);
    const localExtraSize = file.readUInt16LE(local + 28);
    if (local + 30 + localNameSize + localExtraSize + compressed > start ||
        file.subarray(local + 30, local + 30 + localNameSize).toString('utf8').replace(/\\/g, '/') !== name ||
        !name || name.includes('\0') || name.startsWith('/') || /^[a-z]:/i.test(name) ||
        name.split('/').includes('..')) return fail();
    expanded += length;
    if (expanded > 100 * 1024 * 1024) return fail();
    offset += 46 + nameSize + extraSize + commentSize;
  }
  if (offset !== end) return fail();
}
