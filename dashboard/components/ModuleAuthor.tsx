'use client';

import { useState } from 'react';
import type { CatalogModule } from '../lib/catalog';
import { hubRequest } from '../lib/modulehub-api';
import { moduleZip } from '../lib/module-zip';

export function ModuleAuthor({ token, onPublished }: { token: string; onPublished: (item: CatalogModule) => void }) {
  const [kind, setKind] = useState('function');
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [version, setVersion] = useState('1.0.0');
  const [visibility, setVisibility] = useState('private');
  const [provides, setProvides] = useState('[{"id":"run","contractId":"function.transform","version":"1.0.0","binding":"function-pipeline-v1","features":{"schema":"text"}}]');
  const [requires, setRequires] = useState('[]');
  const [source, setSource] = useState('export function createModule({ config, dependencies, http }) {\n  return { ports: { run: async (input) => input } };\n}\n');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function publish() {
    setBusy(true); setMessage('');
    try {
      const outputs: unknown = JSON.parse(provides), inputs: unknown = JSON.parse(requires);
      if (!Array.isArray(outputs) || !Array.isArray(inputs)) throw Error('Ports must be JSON arrays.');
      const manifest = { schemaVersion: 1, id, name, version, runtime: 'node', type: 'service', kind,
        entrypoint: 'src/index.mjs', provides: outputs, requires: inputs };
      const body = new FormData();
      body.set('name', name); body.set('description', 'Module authored in Blueprint');
      body.set('version', version); body.set('visibility', visibility);
      body.set('file', moduleZip({ 'arc-module.json': JSON.stringify(manifest, null, 2), 'src/index.mjs': source }), 'module.zip');
      onPublished(await hubRequest<CatalogModule>(token, '/modules', { method: 'POST', body }));
      setMessage('Module published to ModuleHub.');
    } catch (e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  }
  return <form onSubmit={e => { e.preventDefault(); void publish(); }}>
    <p>Author a reusable Node module. Never include credentials in source or port metadata.</p>
    <label>Kind<select value={kind} onChange={e => setKind(e.target.value)}>
      <option value="function">Function</option><option value="micro-module">Micro-module</option><option value="module">Module</option>
    </select></label>
    <label>Name<input required maxLength={120} value={name} onChange={e => setName(e.target.value)} /></label>
    <label>Manifest ID<input required pattern="[a-zA-Z0-9][a-zA-Z0-9._-]*" value={id} onChange={e => setId(e.target.value)} /></label>
    <label>Version<input required value={version} onChange={e => setVersion(e.target.value)} /></label>
    <label>Visibility<select value={visibility} onChange={e => setVisibility(e.target.value)}>
      <option value="private">Private</option><option value="public">Public</option></select></label>
    <label>Provided ports (JSON)<textarea value={provides} onChange={e => setProvides(e.target.value)} /></label>
    <label>Required ports (JSON)<textarea value={requires} onChange={e => setRequires(e.target.value)} /></label>
    <label>Node source · src/index.mjs<textarea spellCheck={false} rows={8} value={source} onChange={e => setSource(e.target.value)} /></label>
    <button disabled={busy}>{busy ? 'Publishing…' : 'Publish module'}</button>
    {message && <p role="status">{message}</p>}
  </form>;
}
