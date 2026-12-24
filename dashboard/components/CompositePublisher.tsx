'use client';

import { useState } from 'react';
import type { BlueprintNode, BlueprintEdge } from '../lib/api';
import type { CatalogModule } from '../lib/catalog';
import { hubRequest } from '../lib/modulehub-api';
import { moduleZip } from '../lib/module-zip';

export function CompositePublisher({ nodes, edges, catalog, token, onPublished }: {
  nodes: BlueprintNode[]; edges: BlueprintEdge[]; catalog: CatalogModule[]; token: string;
  onPublished: (item: CatalogModule) => void;
}) {
  const [name, setName] = useState('');
  const [id, setId] = useState('');
  const [version, setVersion] = useState('1.0.0');
  const [visibility, setVisibility] = useState('private');
  const [exposed, setExposed] = useState<string[]>([]);
  const [includeConfig, setIncludeConfig] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const modules = nodes.map(n => catalog.find(m => m.versionId === n.moduleVersionId));
  const ports = nodes.flatMap((n, i) => {
    const manifest = modules[i]?.manifest;
    return (['requires', 'provides'] as const).flatMap(direction => (manifest?.[direction] ?? [])
      .filter(p => !edges.some(e => direction === 'requires'
        ? e.target === n.id && e.targetPort === p.id
        : e.source === n.id && e.sourcePort === p.id))
      .map((port, j) => ({ key: direction + '-' + i + '-' + j, nodeId: n.id, direction, port,
        label: (modules[i]?.name ?? n.id) + ' · ' + port.id })));
  });
  const valid = nodes.length > 0 && modules.every(m => m?.manifest) &&
    edges.every(e => e.sourcePort && e.targetPort);
  const missingInputs = ports.filter(p => p.direction === 'requires' && !exposed.includes(p.key));
  async function publish() {
    setBusy(true); setMessage('');
    try {
      if (!valid) throw new Error('Choose uploaded module versions and bind every connection first.');
      if (missingInputs.length) throw new Error('Expose every unconnected required port before publishing.');
      const selected = ports.filter(p => exposed.includes(p.key));
      const inputs = selected.filter(p => p.direction === 'requires').map(p => ({ portId: p.key, nodeId: p.nodeId, targetPort: p.port.id }));
      const outputs = selected.filter(p => p.direction === 'provides').map(p => ({ portId: p.key, nodeId: p.nodeId, sourcePort: p.port.id }));
      const manifest = { schemaVersion: 1, id, name, version, runtime: 'node', type: 'composite', kind: 'composite',
        provides: selected.filter(p => p.direction === 'provides').map(p => ({ ...p.port, id: p.key })),
        requires: selected.filter(p => p.direction === 'requires').map(p => ({ ...p.port, id: p.key })),
        composition: {
          nodes: nodes.map(n => ({ id: n.id, moduleVersionId: n.moduleVersionId,
            ...(includeConfig ? { config: Object.fromEntries(Object.entries(n.config).filter(([key]) => key !== 'arclineNode')) } : {}) })),
          edges: edges.map(e => ({ source: e.source, sourcePort: e.sourcePort, target: e.target, targetPort: e.targetPort })),
          inputs, outputs,
        } };
      const body = new FormData();
      body.set('name', name); body.set('description', 'Composite published from Blueprint');
      body.set('version', version); body.set('visibility', visibility);
      body.set('file', moduleZip({ 'arc-module.json': JSON.stringify(manifest, null, 2) }), 'composite.zip');
      const item = await hubRequest<CatalogModule>(token, '/modules', { method: 'POST', body });
      onPublished(item); setMessage('Composite published to ModuleHub.');
    } catch (e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  }
  return <form onSubmit={e => { e.preventDefault(); void publish(); }}>
    <p>Publish the current graph as a reusable composite using pinned versions and port bindings.</p>
    <label><input type="checkbox" checked={includeConfig} onChange={e => setIncludeConfig(e.target.checked)} />
      Include instance settings</label>
    <p>Settings may contain credentials. Include them only after reviewing and removing all secrets from the nodes.</p>
    <label>Name<input required maxLength={120} value={name} onChange={e => setName(e.target.value)} /></label>
    <label>Manifest ID<input required pattern="[a-z][a-z0-9._-]*" value={id} onChange={e => setId(e.target.value)} /></label>
    <label>Version<input required value={version} onChange={e => setVersion(e.target.value)} /></label>
    <label>Visibility<select value={visibility} onChange={e => setVisibility(e.target.value)}>
      <option value="private">Private</option><option value="public">Public</option></select></label>
    <fieldset><legend>Expose external ports</legend>{ports.map(p => <label key={p.key}>
      <input type="checkbox" checked={exposed.includes(p.key)} onChange={e => setExposed(old =>
        e.target.checked ? [...old, p.key] : old.filter(k => k !== p.key))} /> {p.direction} · {p.label}
    </label>)}</fieldset>
    {!valid && <p>Use uploaded module versions and bind all connections first.</p>}
    {!!missingInputs.length && <p>Expose all unconnected required ports before publishing.</p>}
    <button disabled={!valid || !!missingInputs.length || busy}>{busy ? 'Publishing…' : 'Publish composite'}</button>
    {message && <p role="status">{message}</p>}
  </form>;
}
