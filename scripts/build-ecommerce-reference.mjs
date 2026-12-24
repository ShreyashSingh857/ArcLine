import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

// Run after building the ArcLine backend and starting its API and build worker.
const require = createRequire(import.meta.url);
const { ecommerceComposition } = require('../backend/dist/composition/ecommerce-profile.js');
const base = process.env.ARCLINE_API_URL || 'http://localhost:14301/api';
const origin = process.env.ARCLINE_ORIGIN || 'http://localhost:14300';
const root = path.resolve('.local-modules/ecommerce');
const credentials = process.env.ARCLINE_EMAIL && process.env.ARCLINE_PASSWORD
  ? { email: process.env.ARCLINE_EMAIL, password: process.env.ARCLINE_PASSWORD }
  : { email: `ecommerce-${randomUUID()}@example.invalid`, password: randomBytes(24).toString('hex') };
let token;
async function request(route, method = 'GET', body) {
  const response = await fetch(base + route, { method, headers: {
    Origin: origin, ...(token ? { Authorization: 'Bearer ' + token } : {}),
    ...(body ? { 'Content-Type': 'application/json' } : {}),
  }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json();
  if (!response.ok) throw new Error(`${method} ${route}: ${response.status} ${JSON.stringify(data)}`);
  return data;
}

await mkdir(root, { recursive: true });
if (!process.env.ARCLINE_EMAIL || process.env.ARCLINE_REGISTER === 'true')
  await request('/auth/register', 'POST', credentials);
token = (await request('/auth/login', 'POST', credentials)).accessToken;
const project = await request('/projects', 'POST', { name: 'Ecommerce reference', description: 'ArcLine concrete module integration example' });
const document = ecommerceComposition();
await request(`/projects/${project.id}/composition`, 'PUT', document);
const validation = await request(`/projects/${project.id}/composition/validate`, 'POST', { blueprintId: 'storefront', document: { ...document, revision: 1 } });
if (!validation.valid) throw new Error('Blueprint validation failed: ' + JSON.stringify(validation.diagnostics));
const accessFile = path.join(root, `project-${project.id}.json`);
await writeFile(accessFile, JSON.stringify({ projectId: project.id, ...(process.env.ARCLINE_EMAIL ? {} : credentials) }, null, 2), { mode: 0o600 });
const build = await request(`/projects/${project.id}/concrete-builds`, 'POST', { blueprintId: 'storefront' });
let result;
for (let i = 0; i < 180; i++) {
  result = await request(`/projects/${project.id}/builds/${build.id}`);
  if (['completed', 'failed'].includes(result.status)) break;
  await new Promise(resolve => setTimeout(resolve, 1000));
}
if (result?.status !== 'completed' || !Array.isArray(result.files))
  throw new Error(`Build ${build.id}: ${result?.status} ${result?.error ?? ''}`);
const output = path.join(root, 'builds', build.id);
await mkdir(output, { recursive: true });
for (const file of result.files) {
  const destination = path.resolve(output, file.path);
  if (!destination.startsWith(output + path.sep) || typeof file.content !== 'string') throw new Error('Unsafe build file');
  await mkdir(path.dirname(destination), { recursive: true });
  await writeFile(destination, file.content);
}
console.log(`Project ${project.id}\nBuild ${build.id}\nOutput ${output}\nLocal project details ${accessFile}`);
