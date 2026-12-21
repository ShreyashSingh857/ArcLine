'use client';

import { useEffect, useState } from 'react';
import { request } from '../lib/api';
import { hubRequest } from '../lib/modulehub-api';
import type { AbstractModule, Contract, LabBlueprint, LabDocument, FeatureType } from '../lib/composition';
import type { CatalogModule } from '../lib/catalog';
import { availableBuildVersions, readableDiagnostic } from '../lib/lab-labels';
import styles from './CompositionLab.module.css';

type Selection = Record<string, { moduleId: string; versionId: string }>;
type Build = { id: string; status: string; error?: string; files?: { path: string; content: string }[] };

// Import only declared metadata. The server resolves and validates the selected archive at build time.
export function importHubModules(doc: LabDocument, items: readonly CatalogModule[]): LabDocument {
  const next = structuredClone(doc);
  for (const item of items) {
    const m = item.manifest;
    if (!m) continue;
    const { id, name, version, runtime, type, dataAccess, provides, requires } = m;
    const module: AbstractModule = { id, name, version, runtime, type, ...(dataAccess ? { dataAccess } : {}), provides, requires };
    const existing = next.modules.find(x => x.id === id);
    if (existing && JSON.stringify([existing.id, existing.name, existing.version, existing.runtime, existing.type, existing.dataAccess, existing.provides, existing.requires]) !== JSON.stringify([id, name, version, runtime, type, dataAccess, provides, requires])) {
      throw Error(existing.name + ' already has a profile for version ' + existing.version + ' with different settings. Review that profile under Advanced, or select a matching version in Blueprint.');
    }
    if (!existing) next.modules.push(module);
    for (const p of [...provides, ...requires]) {
      const features = Object.fromEntries(Object.entries(p.features).map(([key, v]) => [key,
        (Array.isArray(v) ? 'strings' : typeof v) as FeatureType]));
      const contract = next.contracts.find(c => c.id === p.contractId);
      if (contract) {
        if (contract.version !== p.version || !contract.bindings.includes(p.binding) ||
          Object.entries(features).some(([k, v]) => contract.features[k] !== v)) {
          throw Error(item.name + ' needs ' + contract.name + ' version ' + p.version + ' with binding ' + p.binding +
            '. The project contract is version ' + contract.version + ' and allows ' + contract.bindings.join(', ') +
            '. Review the contract and its features under Advanced, or choose a compatible module version.');
        }
      } else {
        const c: Contract = { id: p.contractId, name: p.contractId, version: p.version,
          bindings: [p.binding], features, requiresDriver: false };
        next.contracts.push(c);
      }
    }
  }
  return next;
}

export function ModuleBuildPanel({ projectId, token, blueprint, doc, dirty, onImport, nodeNames, pinnedVersions, blockers = [], catalog }: {
  projectId: string; token: string; blueprint: LabBlueprint; doc: LabDocument; dirty: boolean; onImport: (doc: LabDocument) => void;
  nodeNames: ReadonlyMap<string, string>; pinnedVersions?: ReadonlyMap<string, string>; blockers?: readonly string[];
  catalog?: readonly CatalogModule[];
}) {
  const [loadedItems, setLoadedItems] = useState<CatalogModule[]>([]);
  const items = (catalog ?? loadedItems).filter(item => item.manifest);
  const [manualImports, setManualImports] = useState<string[] | null>(null);
  const [selections, setSelections] = useState<Selection>({});
  const [edges, setEdges] = useState<string[]>([]);
  const [baseUrl, setBaseUrl] = useState('http://127.0.0.1:8083/v1');
  const [model, setModel] = useState('gemma-4-E4B-it-Q4_K_M.gguf');
  const [apiKey, setApiKey] = useState('');
  const [build, setBuild] = useState<Build | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (catalog) return;
    let active = true;
    hubRequest<CatalogModule[]>(token, '/modules').then(value => { if (active) setLoadedItems(value); })
      .catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [token, catalog]);
  useEffect(() => {
    if (!build || !['pending', 'running'].includes(build.status)) return;
    let active = true;
    const timer = setTimeout(() => {
      request<Build>('/projects/' + projectId + '/builds/' + build.id, { token })
        .then(result => { if (active) setBuild(result); }).catch(e => { if (active) setError(e.message); });
    }, 1500);
    return () => { active = false; clearTimeout(timer); };
  }, [build, projectId, token]);
  const pinnedIds = new Set(pinnedVersions?.values());
  const importChoices = items.filter(item => !pinnedIds.size || pinnedIds.has(item.versionId));
  const imports = (manualImports ?? (pinnedIds.size ? importChoices
    .filter(item => !doc.modules.some(module => module.id === item.manifest?.id && module.version === item.manifest?.version))
    .map(item => item.id) : [])).filter(id => importChoices.some(item => item.id === id));
  const nodeName = (id: string) => nodeNames.get(id) ?? 'Unavailable module';
  const choices = new Map(blueprint.nodes.map(node => [
    node.id, availableBuildVersions(items, node.moduleId, doc.modules.find(m => m.id === node.moduleId)?.version, pinnedVersions?.get(node.id)),
  ]));
  const resolveItem = (nodeId: string) => {
    const matches = choices.get(nodeId) ?? [];
    if (matches.length === 1) return matches[0];
    return matches.find(item => item.id === selections[nodeId]?.moduleId && item.versionId === selections[nodeId]?.versionId);
  };
  const missing = blueprint.nodes.filter(node => !resolveItem(node.id));
  const portsMissing = blueprint.edges.some(edge => edge.sourcePort === 'unmapped' || edge.targetPort === 'unmapped');
  const unavailable = blockers.length > 0 || missing.length > 0 || portsMissing || !blueprint.nodes.length;
  const adapterEdges = blueprint.edges.filter(edge => edges.includes(edge.id)).map(edge => edge.id);
  async function start() {
    if (unavailable || dirty) return;
    setBusy(true); setError(''); setBuild(null);
    try {
      const resolved = Object.fromEntries(blueprint.nodes.map(n => {
        const item = resolveItem(n.id);
        if (!item) throw Error('Select a ModuleHub version for ' + nodeName(n.id) + '.');
        return [n.id, { moduleId: item.id, versionId: item.versionId }];
      }));
      const next = await request<Build>('/projects/' + projectId + '/module-builds', { token, method: 'POST',
        body: { blueprintId: blueprint.id, selections: resolved, adapterEdges,
          ...(adapterEdges.length ? { ai: { baseUrl, model, apiKey } } : {}) } });
      setBuild(next);
    } catch (e) { setError((e as Error).message); } finally { setApiKey(''); setBusy(false); }
  }
  return <section className={styles.buildPanel} aria-label="ModuleHub build">
    <h3>Prepare a ModuleHub build</h3>
    <p>Import the profiles for your selected ModuleHub uploads, check the connections, then save your changes.</p>
    <details>
      <summary>ModuleHub versions to import ({imports.length} selected)</summary>
      {importChoices.length === 0 && <p>No uploads available. Publish a module in ModuleHub and choose its version on Blueprint.</p>}
      {importChoices.map(item => <label key={item.id} className={styles.check}>
        <input type="checkbox" checked={imports.includes(item.id)} onChange={e => {
          const checked = e.target.checked;
          setManualImports(checked ? [...imports.filter(id =>
            items.find(x => x.id === id)?.manifest?.id !== item.manifest?.id), item.id] : imports.filter(id => id !== item.id));
        }} />
        {item.name} · version {item.version}
      </label>)}
    </details>
    <button className="secondary" disabled={!imports.length} onClick={() => {
      setMessage('');
      try {
        onImport(importHubModules(doc, items.filter(item => imports.includes(item.id))));
        setManualImports([]);
        setError('');
        setMessage('Profiles imported. Review the connections and save the composition.');
      } catch (e) { setError((e as Error).message); }
    }}>Import selected profiles</button>
    <h4>Versions used for this build</h4>
    {blueprint.nodes.map(n => {
      const item = resolveItem(n.id);
      const options = choices.get(n.id) ?? [];
      const pinned = pinnedVersions?.get(n.id);
      if (pinned || !options.length) return <div className={styles.row} key={n.id}>
        <strong>{nodeName(n.id)}</strong>
        <span>{item ? item.name + ' · version ' + item.version : pinned
          ? 'Import the profile for the version selected on Blueprint'
          : 'No matching upload'}</span>
      </div>;
      return <label key={n.id}>{nodeName(n.id)}
        <select value={item?.id ?? ''} onChange={e => {
          const selected = options.find(option => option.id === e.target.value);
          setSelections(previous => ({ ...previous, [n.id]: selected
            ? { moduleId: selected.id, versionId: selected.versionId }
            : { moduleId: '', versionId: '' } }));
        }}>
          <option value="">Choose uploaded version</option>
          {options.map(option => <option key={option.id} value={option.id}>{option.name} · version {option.version}</option>)}
        </select>
      </label>;
    })}
    {blueprint.edges.length > 0 && <details>
      <summary>AI adapter settings</summary>
      <p>Enable an adapter for a specific connection when its provided and required ports need translation.</p>
      {blueprint.edges.map(e => <label key={e.id} className={styles.check}>
        <input type="checkbox" checked={edges.includes(e.id)} onChange={event => setEdges(old => event.target.checked ? [...old, e.id] : old.filter(id => id !== e.id))} />
        {nodeName(e.source)} → {nodeName(e.target)}
      </label>)}
      {!!adapterEdges.length && <>
        <label>AI base URL<input value={baseUrl} onChange={e => setBaseUrl(e.target.value)} /></label>
        <label>AI model<input value={model} onChange={e => setModel(e.target.value)} /></label>
        <label>AI API key<input type="password" autoComplete="off" value={apiKey} onChange={e => setApiKey(e.target.value)} /></label>
        <small>Key is sent for this build and cleared from this form after submission.</small>
      </>}
    </details>}
      <button disabled={dirty || unavailable || busy || (!!adapterEdges.length && (!apiKey || !baseUrl || !model)) || !!build && ['pending', 'running'].includes(build.status)} onClick={() => void start()}>Build from ModuleHub</button>
      {dirty && <small>Save composition before building.</small>}
      {portsMissing && <small>Choose the provided and required ports for each connection before building.</small>}
      {missing.length > 0 && <small>A ModuleHub version is needed for {missing.map(node => nodeName(node.id)).join(', ')}.</small>}
      {blockers.length > 0 && <ul>{blockers.map((reason, index) => <li key={index}>{readableDiagnostic(reason)}</li>)}</ul>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{readableDiagnostic(error)}</p>}
    {build && <div><p role="status">Build status · {build.status}</p>{build.error && <p role="alert">{readableDiagnostic(build.error)}</p>}
      <details><summary>Technical build details</summary><pre>{build.id}{build.error && '\n' + build.error}</pre></details>
      {build.files && <button className="secondary" onClick={() => {
        const url = URL.createObjectURL(new Blob([JSON.stringify(build.files, null, 2)], { type: 'application/json' }));
        const a = document.createElement('a'); a.href = url; a.download = 'arcline-build-' + build.id + '.json'; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }}>Download build files</button>}
    </div>}
  </section>;
}
