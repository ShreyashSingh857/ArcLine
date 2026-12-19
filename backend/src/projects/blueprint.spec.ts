import { BadRequestException } from '@nestjs/common';
import { validateGraph } from './blueprint';

const node = (id: string) => ({ id, moduleVersionId: 'version-1', position: { x: 0, y: 10 }, config: {} });

describe('blueprint integrity', () => {
  it('accepts connected nodes', () => {
    expect(() => validateGraph([node('a'), node('b')], [{ id: 'e', source: 'a', target: 'b' }])).not.toThrow();
  });
  it('rejects duplicate nodes', () => {
    expect(() => validateGraph([node('a'), node('a')], [])).toThrow(BadRequestException);
  });
  it('rejects dangling edges', () => {
    expect(() => validateGraph([node('a')], [{ id: 'e', source: 'a', target: 'missing' }])).toThrow(BadRequestException);
  });
  it('rejects invalid positions', () => {
    expect(() => validateGraph([{ ...node('a'), position: { x: NaN, y: 0 } }], [])).toThrow(BadRequestException);
  });
  it('rejects self connections', () => {
    expect(() => validateGraph([node('a')], [{ id: 'e', source: 'a', target: 'a' }])).toThrow(BadRequestException);
  });
  it('rejects duplicate connections with different identifiers', () => {
    expect(() => validateGraph([node('a'), node('b')], [
      { id: 'e1', source: 'a', target: 'b' }, { id: 'e2', source: 'a', target: 'b' },
    ])).toThrow(BadRequestException);
  });
});
