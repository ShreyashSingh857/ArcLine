import { sourcePreview } from './source-preview';

describe('source preview', () => {
  const files = new Map([
    ['src/index.mjs', Buffer.from('<script>example</script>')],
    ['assets/file.dat', Buffer.from([0, 255])],
    ['large.txt', Buffer.alloc(256 * 1024 + 1)],
  ]);
  it('lists files without contents and reads the exact path as text', () => {
    expect(sourcePreview(files)).toMatchObject({ files: [
      { path: 'assets/file.dat', bytes: 2 }, { path: 'large.txt' }, { path: 'src/index.mjs' },
    ] });
    expect(sourcePreview(files, 'src/index.mjs')).toEqual({ path: 'src/index.mjs', kind: 'text', text: '<script>example</script>' });
    expect(() => sourcePreview(files, '../src/index.mjs')).toThrow('Source file not found');
  });
  it('classifies binary and oversized files for download', () => {
    expect(sourcePreview(files, 'assets/file.dat')).toMatchObject({ kind: 'binary' });
    expect(sourcePreview(files, 'large.txt')).toMatchObject({ kind: 'large' });
  });
});
