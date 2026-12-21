import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesPort } from '../lib/module-compatibility.ts';

test('matches declared contract, version, binding and consumer features regardless of port names', () => {
  const provider = { id: 'offer', contractId: 'catalog', version: '1', binding: 'local',
    features: { shape: 'rows', operations: ['list', 'read'] } };
  const need = { ...provider, id: 'need', features: { shape: 'rows', operations: ['list'] } };
  assert.equal(matchesPort(provider, need), true);
  assert.equal(matchesPort(provider, { ...need, binding: 'http' }), false);
  assert.equal(matchesPort(provider, { ...need, version: '2' }), false);
  assert.equal(matchesPort(provider, { ...need, features: { shape: 'array', operations: ['list'] } }), false);
});
