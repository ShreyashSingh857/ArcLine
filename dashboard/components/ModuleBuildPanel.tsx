'use client';

import { useEffect, useState } from 'react';
import { request } from '../lib/api';
import { hubRequest } from '../lib/modulehub-api';
import type { AbstractModule, Contract, LabBlueprint, LabDocument, FeatureType, Port } from '../lib/composition';

type Manifest = AbstractModule & { schemaVersion: 1; entrypoint: string };
type Listing = { id: string; versionId: string; version: string; name: string; manifest?: Manifest | null };
type Selection = Record<string, { moduleId: string; versionId: string }>;
type Build = { id: string; status: string; error?: string; files?: { path: string; content: string }[] };

// Import only declared metadata. The server resolves and validates the selected archive at build time.
export function importHubModules(doc: LabDocument, items: Listing[]): LabDocument {
  const next = structuredClone(doc);
  for (const item of items) {
    const m = item.manifest;
    if (!m) continue;
    const { id, name, version, runtime, type, dataAccess, provides, requires } = m;
    const module: AbstractModule = { id, name, version, runtime, type, ...(dataAccess ? { dataAccess } : {}), provides, requires };
    const existing = next.modules.find(x => x.id === id);
    if (existing && JSON.stringify([existing.id, existing.name, existing.version, existing.runtime, existing.type, existing.dataAccess, existing.provides, existing.requires]) !== JSON.stringify([id, name, version, runtime, type, dataAccess, provides, requires])) throw Error('Module ID already exists with different metadata: ' + id);
    if (!existing) next.modules.push(module);
    for (const p of [...provides, ...requires]) {
      const features = Object.fromEntries(Object.entries(p.features).map(([key, v]) => [key,
        (Array.isArray(v) ? 'strings' : typeof v) as FeatureType]));
      const contract = next.contracts.find(c => c.id === p.contractId);
      if (contract) {
        if (contract.version !== p.version || !contract.bindings.includes(p.binding) ||
          Object.entries(features).some(([k, v]) => contract.features[k] !== v))
          throw Error('Contract definition needs review: ' + p.contractId);
      } else {
        const c: Contract = { id: p.contractId, name: p.contractId, version: p.version,
          bindings: [p.binding], features, requiresDriver: false };
        next.contracts.push(c);
      }
    }
  }
  return next;
}

export function ModuleBuildPanel({ projectId, token, blueprint, doc, dirty, onImport }: {
  projectId: string; token: string; blueprint?: LabBlueprint; doc: LabDocument; dirty: boolean; onImport: (doc: LabDocument) => void;
}) {
  const [items, setItems] = useState<Listing[]>([]);
  const [imports, setImports] = useState<string[]>([]);
  const [selections, setSelections] = useState<Selection>({});
  const [edges, setEdges] = useState<string[]>([]);
  const [baseUrl, setBaseUrl] = useState('http://127.0.0.1:8083/v1');
  const [model, setModel] = useState('gemma-4-E4B-it-Q4_K_M.gguf');
  const [apiKey, setApiKey] = useState('');
  const [build, setBuild] = useState<Build | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    hubRequest<Listing[]>(token, '/modules').then(v => {
      if (!active) return;
      const concrete = v.filter(x => !!x.manifest);
      setItems(concrete);
      const latest = new Map<string, Listing>();
      const compare = (a: string, b: string) => {
        const x = a.split('.').map(Number), y = b.split('.').map(Number);
        return (x[0] - y[0]) || (x[1] - y[1]) || (x[2] - y[2]);
      };
      for (const item of concrete) {
        const id = item.manifest!.id, previous = latest.get(id);
        if (!previous || compare(item.version, previous.version) > 0) latest.set(id, item);
      }
      setImports([...latest.values()].map(item => item.id));
    })
      .catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [token]);
  useEffect(() => { setSelections({}); setEdges([]); setBuild(null); }, [blueprint?.id]);
  useEffect(() => {
    if (!build || !['pending', 'running'].includes(build.status)) return;
    let active = true;
    const timer = setTimeout(() => {
      request<Build>('/projects/' + projectId + '/builds/' + build.id, { token })
        .then(result => { if (active) setBuild(result); }).catch(e => { if (active) setError(e.message); });
    }, 1500);
    return () => { active = false; clearTimeout(timer); };
  }, [build, projectId, token]);
  const match = (nodeId: string) => {
    const moduleId = blueprint?.nodes.find(n => n.id === nodeId)?.moduleId;
    const abstract = doc.modules.find(m => m.id === moduleId);
    return items.filter(i => i.manifest?.id === moduleId && i.manifest?.version === abstract?.version);
  };
  async function start() {
    if (!blueprint) return;
    setBusy(true); setError(''); setBuild(null);
    try {
      const resolved = Object.fromEntries(blueprint.nodes.map(n => {
        const choice = selections[n.id] ?? (match(n.id).length === 1 ? {
          moduleId: match(n.id)[0].id, versionId: match(n.id)[0].versionId,
        } : undefined);
        if (!choice) throw Error('Select a Hub version for ' + n.id);
        return [n.id, choice];
      }));
      const next = await request<Build>('/projects/' + projectId + '/module-builds', { token, method: 'POST',
        body: { blueprintId: blueprint.id, selections: resolved, adapterEdges: edges,
          ...(edges.length ? { ai: { baseUrl, model, apiKey } } : {}) } });
      setBuild(next);
    } catch (e) { setError((e as Error).message); } finally { setApiKey(''); setBusy(false); }
  }
  return <section style={{ display: 'grid', gap: 10, maxWidth: 720 }} aria-label="ModuleHub build">
    <h3>ModuleHub build</h3>
    <p>Import validated module metadata, save the composition, then select uploaded versions. Standard validation checks direct connections. The build also checks explicitly allowed AI adapter edges.</p>
    <details>
      <summary>Choose Hub modules to import ({imports.length})</summary>
      {items.map(item => <label key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input type="checkbox" checked={imports.includes(item.id)} onChange={e => {
          const checked = e.target.checked;
          setImports(previous => checked ? [...previous.filter(id =>
            items.find(x => x.id === id)?.manifest?.id !== item.manifest?.id), item.id] : previous.filter(id => id !== item.id));
        }} />
        {item.name} · {item.version}
      </label>)}
    </details>
    <button className="secondary" disabled={!imports.length} onClick={() => {
      try { onImport(importHubModules(doc, items.filter(item => imports.includes(item.id)))); setError(''); }
      catch (e) { setError((e as Error).message); }
    }}>Import Hub module metadata</button>
    {blueprint && <>
      {blueprint.nodes.map(n => <label key={n.id}>{doc.modules.find(m => m.id === n.moduleId)?.name ?? n.moduleId}
        <select value={selections[n.id]?.moduleId ?? (match(n.id).length === 1 ? match(n.id)[0].id : '')}
          onChange={e => { const item = items.find(i => i.id === e.target.value); if (item) setSelections(s => ({ ...s, [n.id]: { moduleId: item.id, versionId: item.versionId } })); }}>
          <option value="">Choose uploaded version</option>
          {match(n.id).map(i => <option key={i.id} value={i.id}>{i.name} · {i.version}</option>)}
        </select></label>)}
      {blueprint.edges.map(e => <label key={e.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input type="checkbox" checked={edges.includes(e.id)} onChange={event => setEdges(old => event.target.checked ? [...old, e.id] : old.filter(id => id !== e.id))} />
        Allow AI adapter for {e.source}:{e.sourcePort} → {e.target}:{e.targetPort}
      </label>)}
      {!!edges.length && <>
        <label>AI base URL<input value={baseUrl} onChange={e => setBaseUrl(e.target.value)} /></label>
        <label>AI model<input value={model} onChange={e => setModel(e.target.value)} /></label>
        <label>AI API key<input type="password" autoComplete="off" value={apiKey} onChange={e => setApiKey(e.target.value)} /></label>
        <small>Key is sent for this build and cleared from this form after submission.</small>
      </>}
      <button disabled={dirty || busy || (!!edges.length && (!apiKey || !baseUrl || !model)) || !!build && ['pending', 'running'].includes(build.status)} onClick={() => void start()}>Build from ModuleHub</button>
      {dirty && <small>Save composition before building.</small>}
    </>}
    {error && <p role="alert">{error}</p>}
    {build && <div role="status">Build {build.id} · {build.status} {build.error && <p>{build.error}</p>}
      {build.files && <button className="secondary" onClick={() => {
        const url = URL.createObjectURL(new Blob([JSON.stringify(build.files, null, 2)], { type: 'application/json' }));
        const a = document.createElement('a'); a.href = url; a.download = 'arcline-build-' + build.id + '.json'; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }}>Download build files</button>}
    </div>}
  </section>;
}
