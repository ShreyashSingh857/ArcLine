import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { repairWithRetries, repairAdapter } = require('../backend/dist/ai/adapter-agent.js');
const { checkBuild } = require('../backend/dist/ai/build-check.js');
const config = { baseUrl:process.env.AI_BASE_URL || 'http://127.0.0.1:8083/v1',
  model:process.env.AI_MODEL || 'gemma-4-E4B-it-Q4_K_M.gguf', apiKey:process.env.AI_API_KEY || 'local' };
// Deliberately start with a broken adapter to exercise actual model repair.
const initial = [{path:'src/adapters/demo.mjs',content:'export async function adapt(value) { return value.rows; }'}];
const test = `import assert from 'node:assert/strict';
import {adapt} from './src/adapters/demo.mjs';
const result = await adapt({async list(){return {rows:[1,2]}}});
assert.equal(typeof result?.list, 'function', 'Return a port with list()');
assert.deepEqual(await result.list(), [1,2]);`;
const result = await repairWithRetries(initial, async files => {
  const check = await checkBuild([{path:'package.json',content:'{"private":true,"type":"module"}'}, ...files], test);
  return {ok:check.ok,error:check.output};
}, (files, error, attempt) => repairAdapter(config, files, error + '\nThe provider port has async list() returning {rows}; return a port with async list() returning the rows array.', attempt));
assert(result.attempts >= 2 && result.attempts <= 5);
console.log('Local AI repair passed in', result.attempts, 'attempts.');
