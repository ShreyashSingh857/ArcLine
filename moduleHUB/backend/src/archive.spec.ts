import { inspectZip } from './archive';

function zip(name: string) {
  const bytes = Buffer.from(name);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50);
  local.writeUInt16LE(bytes.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50);
  central.writeUInt16LE(bytes.length, 28);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(46 + bytes.length, 12);
  end.writeUInt32LE(30 + bytes.length, 16);
  return Buffer.concat([local, bytes, central, bytes, end]);
}
describe('ZIP inspection', () => {
  it('accepts a relative file', () => expect(() => inspectZip(zip('src/index.ts'))).not.toThrow());
  it.each(['../secret', '/absolute', 'C:\\secret', 'dir/../../secret'])('rejects %s', name => {
    expect(() => inspectZip(zip(name))).toThrow();
  });
  it('rejects invalid input', () => expect(() => inspectZip(Buffer.from('not zip'))).toThrow());
});
