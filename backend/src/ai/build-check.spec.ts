import { checkBuildFiles } from './build-check';

const files = [
  { path: 'package.json', content: JSON.stringify({ name: 'test', version: '1.0.0' }) },
  { path: 'package-lock.json', content: JSON.stringify({ lockfileVersion: 3, packages: { '': {} } }) },
];
describe('isolated build input', () => {
  it('accepts a pinned package and rejects paths that escape the build context', () => {
    expect(() => checkBuildFiles(files)).not.toThrow();
    for (const path of ['../secret', '.env', '.npmrc', 'Dockerfile', 'node_modules/a.js'])
      expect(() => checkBuildFiles([...files, { path, content: '' }])).toThrow();
  });
  it('rejects non-registry dependencies and unpinned lock entries', () => {
    expect(() => checkBuildFiles([{ ...files[0], content: JSON.stringify({ dependencies: { a: 'file:../a' } }) }, files[1]])).toThrow();
    expect(() => checkBuildFiles([files[0], { ...files[1], content: JSON.stringify({ lockfileVersion: 3, packages: { 'node_modules/a': { resolved: 'http://example.com/a' } } }) }])).toThrow();
  });
});
