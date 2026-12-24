import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';

const root = fileURLToPath(new URL('../../.local-modules/regression', import.meta.url));
const api = process.env.ARCLINE_API_URL || 'http://127.0.0.1:14301/api';
const hub = process.env.MODULEHUB_URL || 'http://127.0.0.1:14302/api';
const modelUrl = 'http://127.0.0.1:8083/v1';
const blueprintId = 'arcline.saved-canvas';
const runId = randomUUID().slice(0, 8);
const runDir = join(root, 'runs', runId);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const statusFile = join(runDir, 'results.json');
const results = [];
const args = process.argv.slice(2);
assert(args.every((arg, i) => ['--case', '--direct', '--ai', '--keep', '--history'].includes(arg) || args[i - 1] === '--case'), 'Use --case <id>, --direct, --ai, --history, or --keep');
const only = args.includes('--case') ? args[args.indexOf('--case') + 1] : null;
assert(!args.includes('--case') || only, 'Supply the case ID');
assert(!(args.includes('--direct') && args.includes('--ai')), 'Choose one filter');
const suite = JSON.parse(await readFile(join(root, 'suite.json'), 'utf8'));
const cases = suite.cases.filter(c => (!only || c.id === only) &&
  (!args.includes('--direct') || !c.edges.some(e => e.adapter)) && (!args.includes('--ai') || c.edges.some(e => e.adapter)));
assert(cases.length, 'No matching cases');
await mkdir(runDir, { recursive: true });

async function request(base, path, { token, method = 'GET', json, form } = {}) {
  const headers = { Origin: process.env.ARCLINE_ORIGIN || 'http://localhost:14300' };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (json !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(base + path, { method, headers, signal: AbortSignal.timeout(40000),
    body: form ?? (json === undefined ? undefined : JSON.stringify(json)) });
  const result = await response.json();
  if (!response.ok) throw Error(method + ' ' + path + ' (' + response.status + '): ' + JSON.stringify(result));
  return result;
}

async function moduleFiles(dir, path = '') {
  const result = [];
  for (const entry of await readdir(join(dir, path), { withFileTypes: true })) {
    const name = path + entry.name;
    if (entry.isDirectory()) result.push(...await moduleFiles(dir, name + '/'));
    else if (entry.isFile()) result.push([name, await readFile(join(dir, name))]);
  }
  return result.sort(([a], [b]) => a.localeCompare(b));
}

function zip(entries) {
  const local = [], central = [];
  let offset = 0;
  for (const [path, data] of entries) {
    assert(/^[A-Za-z0-9_./-]+$/.test(path), 'Unsupported fixture path ' + path);
    const name = Buffer.from(path), checksum = crc32(data);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50); l.writeUInt16LE(20, 4); l.writeUInt32LE(checksum, 14);
    l.writeUInt32LE(data.length, 18); l.writeUInt32LE(data.length, 22); l.writeUInt16LE(name.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6);
    c.writeUInt32LE(checksum, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(name.length, 28); c.writeUInt32LE(offset, 42);
    local.push(l, name, data); central.push(c, name); offset += l.length + name.length + data.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

const credentials = { email: 'regression-' + randomUUID() + '@example.invalid', password: randomBytes(32).toString('hex') };
await request(api, '/auth/register', { method: 'POST', json: credentials });
const published = new Map();

async function publish(name, token) {
  if (published.has(name)) return published.get(name);
  assert(/^[a-z0-9_-]+$/i.test(name), 'Unsafe local fixture name');
  const entries = await moduleFiles(join(root, 'modules', name));
  const manifest = JSON.parse(entries.find(([path]) => path === 'arc-module.json')[1].toString());
  const archive = zip(entries);
  await mkdir(join(root, 'archives'), { recursive: true });
  await writeFile(join(root, 'archives', name + '.zip'), archive);
  const form = new FormData();
  for (const [k, v] of Object.entries({ name: manifest.name, description: 'Local cross-domain regression fixture',
    version: manifest.version, visibility: 'private' })) form.set(k, v);
  form.set('file', new Blob([archive], { type: 'application/zip' }), name + '.zip');
  const module = await request(hub, '/modules', { token, method: 'POST', form });
  assert.deepEqual(module.manifest, manifest);
  assert.equal(module.visibility, 'private');
  published.set(name, module);
  return module;
}

function importProfiles(document, modules) {
  const profiles = new Map(document.modules.map(m => [m.id, m]));
  const contracts = new Map(document.contracts.map(c => [c.id, c]));
  const addedContracts = new Set();
  for (const { manifest } of modules) {
    const { entrypoint, schemaVersion, ...profile } = manifest;
    if (profiles.has(profile.id)) assert.deepEqual(profiles.get(profile.id), profile, 'Conflicting module profile ' + profile.id);
    else profiles.set(profile.id, profile);
    for (const port of [...profile.provides, ...profile.requires]) {
      if (!contracts.has(port.contractId)) {
        contracts.set(port.contractId, { id: port.contractId, name: port.contractId, version: port.version,
          bindings: [port.binding], features: {}, requiresDriver: false });
        addedContracts.add(port.contractId);
      }
      const contract = contracts.get(port.contractId), added = addedContracts.has(port.contractId);
      assert.equal(contract.version, port.version, 'Conflicting version for ' + port.contractId);
      if (!contract.bindings.includes(port.binding) && added) contract.bindings.push(port.binding);
      assert(contract.bindings.includes(port.binding), 'Existing project contract ' + port.contractId + ' rejects ' + port.binding);
      for (const [key, value] of Object.entries(port.features)) {
        const type = Array.isArray(value) ? 'strings' : typeof value;
        if (added && !Object.hasOwn(contract.features, key)) contract.features[key] = type;
        assert.equal(contract.features[key], type, 'Conflicting feature type for ' + port.contractId);
      }
    }
  }
  return { ...document, modules: [...profiles.values()], contracts: [...contracts.values()] };
}

function docker(cwd, env, args, timeout = 180000) {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', args, { cwd, env, windowsHide: true, timeout });
    let output = '', errors = '';
    child.stdout.on('data', data => { output = (output + data).slice(-50000); });
    child.stderr.on('data', data => { errors = (errors + data).slice(-50000); });
    child.on('error', reject);
    child.on('close', (code, signal) => code === 0 ? resolve(output.trim()) :
      reject(Error('Docker ' + args.at(-1) + ' failed (' + (code ?? signal) + ')\n' + errors.slice(-5000))));
  });
}

async function verifyRunning(test, output, receipt) {
  const prefix = ['compose', '-p', 'arcline-regression-' + runId + '-' + test.id];
  const env = { ...process.env, APP_DB_PASSWORD: randomBytes(24).toString('hex'), APP_HOST_PORT: '0' };
  try {
    await docker(output, env, [...prefix, 'up', '-d', '--build']);
    const location = await docker(output, env, [...prefix, 'port', 'app', '4000']);
    const port = location.match(/:(\d+)$/)?.[1];
    assert(port && Number(port) > 0, 'Could not resolve application port');
    const url = 'http://127.0.0.1:' + port;
    let lastError;
    for (let attempt = 0; attempt < 30; attempt++) {
      try {
        const home = await fetch(url + '/', { signal: AbortSignal.timeout(3000) });
        assert.equal(home.status, 200, 'Home returned an unexpected status');
        assert((await home.text()).includes(test.expected.title), 'Home title missing');
        const items = await fetch(url + test.expected.route, { signal: AbortSignal.timeout(3000) });
        assert.equal(items.status, 200, 'Items endpoint returned an unexpected status');
        const actual = await items.json();
        assert.equal(actual.title, test.expected.title, 'API title mismatch');
        assert.equal(actual.storage, test.expected.storage, 'API storage mismatch');
        assert.equal(actual.items?.[0]?.name, test.expected.item, 'First item mismatch');
        if (test.expected.items) {
          assert.deepEqual(actual.items.map(item => item.name), test.expected.items, 'Named item list mismatch');
        }
        let filtered;
        if (test.expected.category) {
          const response = await fetch(url + test.expected.route + '?category=' + encodeURIComponent(test.expected.category),
            { signal: AbortSignal.timeout(3000) });
          assert.equal(response.status, 200, 'Filtered items endpoint returned an unexpected status');
          filtered = await response.json();
          assert.deepEqual(filtered.items.map(item => item.name), [test.expected.item], 'Named category filter mismatch');
        }
        if (test.expected.storage === 'postgres') {
          const services = await docker(output, env, [...prefix, 'ps', '--services', '--filter', 'status=running']);
          assert(services.split(/\s+/).includes('postgres'), 'PostgreSQL service was not running');
        }
        receipt.http = { home: home.status, items: items.status, actual, filtered };
        if (args.includes('--keep')) receipt.url = url;
        return;
      } catch (error) { lastError = error; await sleep(700); }
    }
    throw lastError;
  } catch (error) {
    const logs = await docker(output, env, [...prefix, 'logs', '--tail', '20']).catch(() => '');
    await writeFile(join(runDir, test.id + '-runtime.log'), logs);
    throw error;
  } finally {
    if (!receipt.url) await docker(output, env, [...prefix, 'down']).catch(error => { receipt.cleanupError = error.message; });
  }
}

async function run(test, receipt) {
  const { accessToken: token } = await request(api, '/auth/login', { method: 'POST', json: credentials });
  const modules = new Map();
  for (const node of test.nodes) modules.set(node.id, await publish(node.module, token));
  const project = await request(api, '/projects', { token, method: 'POST',
    json: { name: 'Regression ' + test.title + ' ' + runId, description: 'Fresh local test project' } });
  receipt.projectId = project.id;
  const path = '/projects/' + project.id;
  const currentModel = await request(api, path + '/data-model', { token });
  const savedModel = test.model ? await request(api, path + '/data-model', { token, method: 'PUT',
    json: { ...test.model, revision: currentModel.revision } }) : null;
  const edges = test.edges.map(({ adapter, ...edge }, index) => ({ ...edge, id: edge.id ?? 'edge-' + index }));
  const nodes = test.nodes.map((n, i) => ({ id: n.id, moduleId: modules.get(n.id).manifest.id, position: n.position ?? { x: i * 240, y: 0 } }));
  const canvas = await request(api, path + '/blueprint', { token });
  await request(api, path + '/blueprint', { token, method: 'PUT', json: { schemaVersion: 1, name: test.title, revision: canvas.revision,
    nodes: nodes.map(n => {
      const pkg = modules.get(n.id);
      const role = pkg.manifest.provides.some(p => p.contractId === 'sql.postgres') ? 'postgresql' :
        pkg.manifest.type === 'ui' ? 'dashboard' : 'backend';
      const config = { arclineNode: { role } };
      if (role === 'postgresql') {
        assert(savedModel?.revision > 0, 'The PostgreSQL fixture needs a saved schema revision');
        config.postgres = { connectionMode: 'pool', schema: { kind: 'saved-model', revision: savedModel.revision } };
        receipt.schemaRevision = savedModel.revision;
      }
      return { id: n.id, moduleVersionId: pkg.versionId, position: n.position, config };
    }),
    edges: edges.map(({ id, source, target }) => ({ id, source, target })) } });
  const current = await request(api, path + '/composition', { token });
  const composition = importProfiles(current, [...modules.values()]);
  const doc = await request(api, path + '/composition', { token, method: 'PUT', json: {
    ...composition, blueprints: [...composition.blueprints.filter(b => b.id !== blueprintId), { id: blueprintId, name: test.title, nodes, edges }],
  } });
  const validation = await request(api, path + '/composition/validate', { token, method: 'POST', json: { document: doc, blueprintId } });
  const adapterEdges = edges.filter((_, i) => test.edges[i].adapter).map(edge => edge.id);
  if (adapterEdges.length) {
    assert(validation.diagnostics.some(d => d.code === 'FEATURE_MISMATCH' && adapterEdges.includes(d.edgeId)), 'Expected adapter mismatch not detected');
    assert(validation.diagnostics.filter(d => d.severity === 'error').every(d => d.code === 'FEATURE_MISMATCH' && adapterEdges.includes(d.edgeId)),
      'Adapter case has other validation errors: ' + JSON.stringify(validation.diagnostics));
  } else {
    assert(validation.plan, 'Direct validation failed: ' + JSON.stringify(validation.diagnostics));
    if (edges.length) {
      const badEdges = edges.map((edge, index) => index === 0 ? { ...edge, targetPort: 'not-a-real-port' } : edge);
      const badDocument = { ...doc, blueprints: doc.blueprints.map(b => b.id === blueprintId ? { ...b, edges: badEdges } : b) };
      const rejected = await request(api, path + '/composition/validate', { token, method: 'POST', json: { document: badDocument, blueprintId } });
      assert(!rejected.plan && rejected.diagnostics.some(d => d.severity === 'error'), 'Invalid port mapping unexpectedly validated');
      receipt.invalidPortRejected = true;
    }
  }
  const selections = Object.fromEntries([...modules].map(([id, module]) => [id, { moduleId: module.id, versionId: module.versionId }]));
  const build = await request(api, path + '/module-builds', { token, method: 'POST', json: { blueprintId, selections, adapterEdges,
    ...(adapterEdges.length ? { ai: { baseUrl: modelUrl, model: receipt.model, apiKey: 'local' } } : {}) } });
  receipt.buildId = build.id;
  let built;
  for (let i = 0; i < 600; i++) {
    built = await request(api, path + '/builds/' + build.id, { token });
    if (built.status === 'failed') throw Error(built.error || 'ArcEngine reported build failure');
    if (built.status === 'completed') break;
    await sleep(1200);
  }
  assert.equal(built.status, 'completed', 'ArcEngine build did not complete');
  if (args.includes('--history')) {
    const reopened = await request(api, '/auth/login', { method: 'POST', json: credentials });
    const builds = await request(api, path + '/builds', { token: reopened.accessToken });
    const entry = builds.find(item => item.id === build.id);
    assert.equal(entry?.status, 'completed', 'Build is missing from reopened project history');
    assert(!('files' in entry) && !('snapshot' in entry), 'History should return summary rows only');
    built = await request(api, path + '/builds/' + build.id, { token: reopened.accessToken });
    assert(built.files?.length, 'Could not recover the completed export');
    receipt.historyRecovered = true;
  }
  receipt.attempts = built.attempts;
  const output = join(runDir, test.id);
  receipt.output = output;
  for (const file of built.files) {
    const filename = resolve(output, file.path);
    assert(filename.startsWith(output + sep), 'Unsafe artifact path');
    await mkdir(dirname(filename), { recursive: true });
    await writeFile(filename, file.content);
  }
  if (adapterEdges.length) assert(built.files.some(file => file.path.startsWith('adapters/')), 'Adapter missing from export');
  await verifyRunning(test, output, receipt);
}

async function localModel() {
  const response = await fetch(modelUrl + '/models', { signal: AbortSignal.timeout(4000) });
  assert(response.ok, 'Local endpoint not ready');
  const available = (await response.json()).data;
  const id = available?.find(m => /gemma[- _]?4.*e4b/i.test(m.id))?.id;
  assert(id, 'Gemma 4 E4B was not advertised by the local server');
  return id;
}

for (const test of cases) {
  assert(/^[a-z0-9-]+$/.test(test.id), 'Unsafe case ID');
  const start = Date.now();
  const receipt = { id: test.id, title: test.title, status: 'running', mode: test.edges.some(e => e.adapter) ? 'ai' : 'direct' };
  results.push(receipt);
  try {
    if (receipt.mode === 'ai') {
      try { receipt.model = await localModel(); }
      catch (error) { receipt.status = 'skipped'; receipt.error = error.message; }
    }
    if (receipt.status !== 'skipped') {
      await run(test, receipt);
      receipt.status = 'passed';
    }
  } catch (error) { receipt.status = 'failed'; receipt.error = error.message; }
  finally {
    receipt.elapsedMs = Date.now() - start;
    await writeFile(statusFile, JSON.stringify(results, null, 2) + '\n');
    console.log(receipt.status.toUpperCase(), receipt.id, receipt.error ?? receipt.buildId ?? '');
  }
}
console.log('Report:', statusFile);
if (results.some(result => result.status !== 'passed')) process.exitCode = 1;
