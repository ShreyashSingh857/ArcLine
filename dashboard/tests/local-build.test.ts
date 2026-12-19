import test from 'node:test';
import assert from 'node:assert/strict';
import { isActiveBuild, type Build } from '../lib/local-build.ts';

test('only pending and running builds need polling', () => {
  const build: Build = { id: 'b', revision: 1, status: 'pending' };
  assert.equal(isActiveBuild(null), false);
  assert.equal(isActiveBuild(build), true);
  assert.equal(isActiveBuild({ ...build, status: 'running' }), true);
  assert.equal(isActiveBuild({ ...build, status: 'completed' }), false);
  assert.equal(isActiveBuild({ ...build, status: 'failed' }), false);
});
