import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { crc32 } from 'node:zlib';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, join, dirname, sep } from 'node:path';

// Local development only. Publishes through the authenticated Hub upload API.
const root = resolve('.local-modules/ecommerce-v2');
const receiptPath = join(root, 'pipeline-receipt.json');
const accessPath = join(root, 'project-access.json');
const api = process.env.ARCLINE_API_URL || 'http://127.0.0.1:14301/api';
const hub = process.env.MODULEHUB_URL || 'http://127.0.0.1:14302/api';
const names = ['database', 'catalog', 'payments', 'orders', 'storefront'];
async function optional(file) { try { return JSON.parse(await readFile(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return undefined; throw e; } }
async function save(file, value) { await writeFile(file, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 }); }
async function request(base, route, { token, method = 'GET', json, body, status } = {}) {
  const headers = { Origin: process.env.ARCLINE_ORIGIN || 'http://localhost:14300' };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
  let response;
  for (let attempt = 0; ; attempt++) {
    try { response = await fetch(base + route, { method, headers, body }); break; }
    catch (e) {
      if (method !== 'GET' || attempt >= 4) throw e;
      await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
    }
  }
  const result = await response.json();
  if (status ? response.status !== status : !response.ok) throw Error(method + ' ' + route + ': ' + response.status + ' ' + JSON.stringify(result));
  return result;
}
async function files(dir, prefix = '') {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = prefix + entry.name;
    if (entry.isDirectory()) out.push(...await files(join(dir, entry.name), path + '/'));
    else if (entry.isFile() && /\.(mjs|js|json|html|css|svg|md|txt)$/i.test(path)) out.push([path, await readFile(join(dir, entry.name))]);
  }
  return out.sort(([a], [b]) => a.localeCompare(b));
}
function zip(entries) {
  const local = [], central = []; let offset = 0;
  for (const [path, data] of entries) {
    const name = Buffer.from(path), checksum = crc32(data);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4);
    l.writeUInt32LE(checksum, 14); l.writeUInt32LE(data.length, 18); l.writeUInt32LE(data.length, 22); l.writeUInt16LE(name.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6);
    c.writeUInt32LE(checksum, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(name.length, 28); c.writeUInt32LE(offset, 42);
    local.push(l, name, data); central.push(c, name); offset += l.length + name.length + data.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}
const field = (name, type, extra = {}) => ({ id: name, name, type, required: true, unique: false, ...extra });
const entity = (name, fields) => ({ id: name, name, fields });
const model = { schemaVersion: 1, entities: [
  entity('Product', [field('id','uuid',{unique:true}),field('name','string'),field('description','string'),field('priceCents','integer'),field('stock','integer'),field('category','enum',{values:['AUDIO','HOME','ACCESSORIES']})]),
  entity('CommerceOrder', [field('id','uuid',{unique:true}),field('customerName','string'),field('customerEmail','string'),field('address','string'),field('totalCents','integer'),field('status','string'),field('idempotencyKey','uuid',{required:false,unique:true}),field('requestHash','string')]),
  entity('CommerceOrderItem', [field('orderId','uuid'),field('productId','uuid'),field('name','string'),field('quantity','integer'),field('priceCents','integer')]),
], relationships: [
  { id:'item-order',sourceEntityId:'CommerceOrderItem',sourceFieldId:'orderId',targetEntityId:'CommerceOrder',targetFieldId:'id',onDelete:'cascade' },
  { id:'item-product',sourceEntityId:'CommerceOrderItem',sourceFieldId:'productId',targetEntityId:'Product',targetFieldId:'id',onDelete:'restrict' },
] };

await mkdir(root, { recursive: true });
const archiveDir = join(root, 'archives');
await mkdir(archiveDir, { recursive:true });
const archives = new Map();
for (const name of names) {
  const entries = await files(join(root, name));
  const manifest = JSON.parse(entries.find(([p]) => p === 'arc-module.json')[1].toString());
  const archive = zip(entries);
  archives.set(name, archive);
  await writeFile(join(archiveDir, name + '-' + manifest.version + '.zip'), archive);
}
if (process.env.ARCLINE_ARCHIVES_ONLY) {
  console.log('Saved local module archives:', archiveDir);
  process.exit(0);
}
let credentials = await optional(accessPath);
if (!credentials) {
  credentials = { email: 'commerce-pipeline-' + randomUUID() + '@example.invalid', password: randomBytes(24).toString('hex') };
  await request(api, '/auth/register', { method:'POST', json:credentials });
  await save(accessPath, credentials);
}
const { accessToken: token } = await request(api, '/auth/login', { method:'POST', json:credentials });
assert(token);
let receipt = await optional(receiptPath);
let build;
if (process.env.ARCLINE_RESUME_BUILD) {
  if (!receipt?.projectId) throw Error('No saved project to resume');
  build = { id:process.env.ARCLINE_RESUME_BUILD };
} else {
const published = {};
for (const name of names) {
  const archive = archives.get(name);
  const manifest = JSON.parse(await readFile(join(root, name, 'arc-module.json'), 'utf8'));
  // Existing matching uploads may be reused only after verifying their actual source.
  const listing = await request(hub, '/modules', { token });
  let module;
  for (const item of listing.filter(m => m.manifest?.id === manifest.id && m.version === manifest.version)) {
    const response = await fetch(hub + '/modules/' + item.id + '/source', { headers: { Authorization:'Bearer ' + token } });
    if (response.ok && Buffer.from(await response.arrayBuffer()).equals(archive)) { module = item; break; }
  }
  if (!module) {
    const form = new FormData();
    for (const [k,v] of Object.entries({ name:manifest.name, description:'Local commerce pipeline integration module', version:manifest.version, visibility:'public' })) form.set(k,v);
    form.set('file', new Blob([archive], { type:'application/zip' }), name + '.zip');
    module = await request(hub, '/modules', { token, method:'POST', body:form });
  }
  assert.deepEqual(module.manifest, manifest);
  published[name] = module;
  console.log('Validated Hub module:', name, module.id);
}
if (!receipt?.projectId) {
  const project = await request(api, '/projects', { token, method:'POST', json:{ name:'Commerce pipeline', description:'Built from validated Hub modules' } });
  receipt = { projectId:project.id }; await save(receiptPath, receipt);
}
const project = '/projects/' + receipt.projectId;
const currentModel = await request(api, project + '/data-model', { token });
if (!currentModel.entities.length) await request(api, project + '/data-model', { token, method:'PUT', json:{ ...model, revision:currentModel.revision } });
const contracts = [
  {id:'sql.postgres',name:'PostgreSQL pool',version:'1.0.0',bindings:['postgres-pool'],features:{dialect:'string'},requiresDriver:false},
  {id:'commerce.catalog',name:'Commerce catalog',version:'1.0.0',bindings:['in-process'],features:{shape:'string'},requiresDriver:false},
  {id:'commerce.orders',name:'Commerce orders',version:'1.0.0',bindings:['in-process'],features:{},requiresDriver:false},
  {id:'commerce.payments',name:'Commerce payments',version:'1.0.0',bindings:['in-process'],features:{},requiresDriver:false},
];
const modules = names.map(name => { const {schemaVersion,entrypoint,...metadata} = published[name].manifest; return metadata; });
const positions = { database:{x:0,y:0}, payments:{x:0,y:240}, catalog:{x:320,y:-80},
  orders:{x:320,y:180}, storefront:{x:640,y:40} };
const nodes = names.map(name => ({id:name,moduleId:published[name].manifest.id,position:positions[name]}));
const edges = [
  {id:'db-catalog',source:'database',sourcePort:'database',target:'catalog',targetPort:'database'},
  {id:'db-orders',source:'database',sourcePort:'database',target:'orders',targetPort:'database'},
  {id:'payments-orders',source:'payments',sourcePort:'payments',target:'orders',targetPort:'payments'},
  {id:'catalog-web',source:'catalog',sourcePort:'catalog',target:'storefront',targetPort:'catalog'},
  {id:'orders-web',source:'orders',sourcePort:'orders',target:'storefront',targetPort:'orders'},
];
// Save the same topology in the main Blueprint editor. The Lab reuses the
// stable node and edge IDs to associate each canvas node with its Hub metadata.
const canvas = await request(api, project + '/blueprint', { token });
await request(api, project + '/blueprint', { token, method:'PUT', json:{
  schemaVersion:1, revision:canvas.revision, name:'Commerce storefront',
  nodes:nodes.map(n => ({id:n.id, moduleVersionId:published[n.id].versionId, position:n.position, config:{}})),
  edges:edges.map(({id,source,target}) => ({id,source,target})),
} });
const current = await request(api, project + '/composition', { token });
const blueprintId = 'arcline.saved-canvas';
const doc = await request(api, project + '/composition', { token, method:'PUT', json:{schemaVersion:1,revision:current.revision,contracts,drivers:[],modules,blueprints:[{id:blueprintId,name:'Commerce storefront',nodes,edges}]} });
const preview = await request(api, project + '/composition/validate', { token, method:'POST', json:{blueprintId,document:doc} });
assert(preview.diagnostics.some(d => d.code === 'FEATURE_MISMATCH' && d.edgeId === 'catalog-web'));
const selections = Object.fromEntries(names.map(name => [name,{moduleId:published[name].id,versionId:published[name].versionId}]));
receipt = { ...receipt, modules:Object.fromEntries(names.map(n => [n,published[n].id])) };
await save(receiptPath, receipt);
build = await request(api, project + '/module-builds', { token, method:'POST', json:{
  blueprintId, selections, adapterEdges:['catalog-web'],
  ai:{baseUrl:process.env.AI_BASE_URL || 'http://127.0.0.1:8083/v1',model:process.env.AI_MODEL || 'gemma-4-E4B-it-Q4_K_M.gguf',apiKey:process.env.AI_API_KEY || 'local'},
} });
}
const project = '/projects/' + receipt.projectId;
console.log('Build queued:', build.id);
for (let i = 0; i < 1200; i++) {
  const status = await request(api, project + '/builds/' + build.id, { token });
  if (status.status === 'failed') throw Error(status.error || 'Build failed');
  if (status.status === 'completed') {
    const destination = resolve(root, 'builds', build.id);
    for (const file of status.files) {
      const target = resolve(destination, file.path);
      if (!target.startsWith(destination + sep)) throw Error('Unsafe output path');
      await mkdir(dirname(target), { recursive:true }); await writeFile(target, file.content);
    }
    await save(receiptPath, { ...receipt, buildId:build.id });
    console.log('Completed in', status.attempts, 'attempt(s). Output:', destination);
    process.exit(0);
  }
  await new Promise(r => setTimeout(r, 1000));
}
throw Error('Timed out waiting for build');
