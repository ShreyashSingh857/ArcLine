import { crc32, deflateRawSync } from 'node:zlib';
import { validateConcreteArchive } from './concrete-manifest';
import { readZipFiles } from './zip-files';

function zip(entries: [string, string][]) {
  const locals: Buffer[] = [], central: Buffer[] = []; let offset = 0;
  for (const [name, content] of entries) {
    const n = Buffer.from(name), data = Buffer.from(content), compressed = deflateRawSync(data);
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc32(data), 14); local.writeUInt32LE(compressed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50); c.writeUInt16LE(8, 10);
    c.writeUInt32LE(crc32(data), 16); c.writeUInt32LE(compressed.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    locals.push(local, n, compressed); central.push(c, n); offset += local.length + n.length + compressed.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}
const manifest = { schemaVersion: 1, id: 'catalog', name: 'Catalog', version: '1.0.0', runtime: 'node', type: 'service',
  entrypoint: 'src/index.mjs', provides: [{ id: 'catalog', contractId: 'commerce.catalog', version: '1.0.0', binding: 'http', features: {} }], requires: [] };
const bundle = (m: unknown = manifest) => zip([['arc-module.json', JSON.stringify(m)], ['src/index.mjs', 'export const run = () => {};']]);
describe('concrete module ZIP', () => {
  it('accepts a source-free composite with validated boundary ports', () => {
    const { entrypoint: _entry, ...base } = manifest;
    const composite = { ...base, kind: 'composite', composition: {
      nodes: [{ id: 'child', moduleVersionId: 'version-1', config: { enabled: true } }],
      edges: [], inputs: [], outputs: [{ portId: 'catalog', nodeId: 'child', sourcePort: 'catalog' }],
    } };
    expect(validateConcreteArchive(zip([['arc-module.json', JSON.stringify(composite)]]))).toEqual(composite);
    expect(() => validateConcreteArchive(bundle({ ...composite, composition: {
      ...composite.composition, outputs: [{ portId: 'missing', nodeId: 'child', sourcePort: 'catalog' }],
    } }))).toThrow();
    expect(() => validateConcreteArchive(bundle({ ...composite, composition: {
      ...composite.composition, nodes: [{ id: 'a', moduleVersionId: 'v1' }, { id: 'b', moduleVersionId: 'v2' }],
      edges: [{ source: 'a', sourcePort: 'x', target: 'b', targetPort: 'x' }, { source: 'b', sourcePort: 'x', target: 'a', targetPort: 'x' }],
    } }))).toThrow();
  });
  it('validates a compressed manifest and entrypoint', () => expect(validateConcreteArchive(bundle())).toEqual(manifest));
  it('rejects missing entrypoints and invalid ports', () => {
    expect(() => validateConcreteArchive(bundle({ ...manifest, entrypoint: 'src/missing.mjs' }))).toThrow();
    expect(() => validateConcreteArchive(bundle({ ...manifest, provides: [{ id: 'bad' }] }))).toThrow();
  });
  it('rejects duplicate and unsafe paths', () => {
    expect(() => readZipFiles(zip([['a', 'x'], ['A', 'y']]))).toThrow();
    expect(() => readZipFiles(zip([['../escape', 'x']]))).toThrow();
  });
});
