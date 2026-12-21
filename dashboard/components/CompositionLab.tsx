'use client';

import { useEffect, useRef, useState } from 'react';
import { ReactFlow, Background, Controls, type NodeChange, type Node, type Edge, applyNodeChanges } from '@xyflow/react';
import { loadLab, saveLab, validateLab, uid, type LabDocument, type LabValidation, type LabBlueprint, type Contract, type Driver, type AbstractModule } from '../lib/composition';
import type { Blueprint } from '../lib/api';
import { canvasId, projectCanvas } from '../lib/canvas-composition';
import styles from './CompositionLab.module.css';
import { MetadataFields } from './MetadataFields';
import { ModuleBuildPanel } from './ModuleBuildPanel';
import { LocalBuild } from './LocalBuild';
import { request } from '../lib/api';

type Section = 'contracts' | 'drivers' | 'modules' | 'blueprints';
type Item = Contract | Driver | AbstractModule | LabBlueprint;
const labels: Record<Section, string> = { contracts: 'Contracts', drivers: 'Drivers', modules: 'Abstract modules', blueprints: 'Blueprints' };
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(x => typeof x === 'string');
function portShape(v: unknown): boolean {
  return record(v) && ['id', 'contractId', 'version', 'binding'].every(k => typeof v[k] === 'string') &&
    record(v.features) && Object.values(v.features).every(x => typeof x === 'string' || typeof x === 'boolean' ||
      (typeof x === 'number' && Number.isFinite(x)) || strings(x));
}
function itemShape(v: Record<string, unknown>, section: Section): boolean {
  if (typeof v.name !== 'string') return false;
  if (section === 'contracts') return typeof v.version === 'string' && strings(v.bindings) && record(v.features) &&
    Object.values(v.features).every(t => ['string', 'number', 'boolean', 'strings'].includes(t as string)) && typeof v.requiresDriver === 'boolean';
  if (section === 'drivers') return ['contractId', 'version', 'binding', 'runtime'].every(k => typeof v[k] === 'string') &&
    (v.dataAccess === undefined || typeof v.dataAccess === 'string');
  if (section === 'modules') return ['type', 'version', 'runtime'].every(k => typeof v[k] === 'string') &&
    (v.dataAccess === undefined || typeof v.dataAccess === 'string') && Array.isArray(v.provides) && v.provides.every(portShape) &&
    Array.isArray(v.requires) && v.requires.every(portShape);
  return Array.isArray(v.nodes) && v.nodes.every(n => record(n) && typeof n.id === 'string' && typeof n.moduleId === 'string' &&
    record(n.position) && typeof n.position.x === 'number' && typeof n.position.y === 'number') &&
    Array.isArray(v.edges) && v.edges.every(e => record(e) &&
      ['id', 'source', 'sourcePort', 'target', 'targetPort'].every(k => typeof e[k] === 'string') &&
      (e.driverId === undefined || typeof e.driverId === 'string'));
}
function template(section: Section, doc: LabDocument): Item {
  const id = uid(), contract = doc.contracts[0];
  if (section === 'contracts') return { id, name: 'New contract', version: '1.0.0', bindings: ['example'], features: {}, requiresDriver: false };
  if (section === 'drivers') return { id, name: 'New driver', contractId: contract?.id ?? '', version: contract?.version ?? '1.0.0', binding: contract?.bindings[0] ?? '', runtime: 'node' };
  if (section === 'modules') return { id, name: 'New module', type: 'service', version: '1.0.0', runtime: 'node', provides: [], requires: [] };
  return { id, name: 'New blueprint', nodes: [], edges: [] };
}
function JsonEditor({ item, section, onApply }: { item: Item; section: Section; onApply: (value: Item) => void }) {
  const [text, setText] = useState(JSON.stringify(item, null, 2));
  const [error, setError] = useState('');
  useEffect(() => { setText(JSON.stringify(item, null, 2)); setError(''); }, [item]);
  return <div className={styles.editor}>
    <label>Metadata JSON<textarea spellCheck={false} value={text} onChange={e => setText(e.target.value)} /></label>
    <button onClick={() => {
      try {
        const value = JSON.parse(text);
        if (!value || typeof value !== 'object' || Array.isArray(value) || value.id !== item.id || typeof value.name !== 'string') throw new Error('Keep the original id and provide a name.');
        if (!itemShape(value, section)) throw new Error('Required metadata fields are missing or invalid.');
        onApply(value); setError('');
      } catch (e) { setError((e as Error).message); }
    }}>Apply metadata</button>
    {error && <p role="alert">{error}</p>}
  </div>;
}

export function CompositionLab({ projectId, token, onDirtyChange, canvas, focusCanvas, canvasDirty }: {
  canvas?: Blueprint; focusCanvas: number; canvasDirty: boolean; projectId: string; token: string; onDirtyChange: (dirty: boolean) => void }) {
  const [stored, setDoc] = useState<LabDocument | null>(null);
  const doc = stored && canvas?.revision ? { ...stored, blueprints: [
    projectCanvas(canvas, stored), ...stored.blueprints.filter(b => b.id !== canvasId),
  ] } : stored;
  const [section, setSection] = useState<Section>('blueprints');
  const [selected, setSelected] = useState('');
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState('');
  const [result, setResult] = useState<LabValidation | null>(null);
  const [busy, setBusy] = useState(false);
  const [moduleChoice, setModuleChoice] = useState('');
  const [source, setSource] = useState('');
  const [target, setTarget] = useState('');
  const [sourcePort, setSourcePort] = useState('');
  const [targetPort, setTargetPort] = useState('');
  const [driver, setDriver] = useState('');
  async function reload() {
    setBusy(true);
    try { const next = await loadLab(projectId, token); setDoc(next); setSelected(canvas?.revision ? canvasId : next.blueprints[0]?.id ?? ''); setSection('blueprints'); setDirty(false); setResult(null); setMessage(''); }
    catch (e) { setMessage((e as Error).message); } finally { setBusy(false); }
  }
  useEffect(() => { void reload(); }, [projectId, token]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);
  const loaded = !!stored;
  useEffect(() => {
    if (loaded && canvas?.revision) {
      setSection('blueprints'); setSelected(canvasId); setResult(null); setMessage('');
    }
  }, [canvas, focusCanvas, loaded]);
  function edit(next: LabDocument) { setDoc(next); setDirty(true); setResult(null); setMessage(''); }
  const item = doc?.[section].find(x => x.id === selected);
  const blueprint = section === 'blueprints' ? doc?.blueprints.find(x => x.id === selected) : undefined;
  const linked = blueprint?.id === canvasId;
  const incomplete = linked && (blueprint.nodes.some(n => n.moduleId === 'unmapped') ||
    blueprint.edges.some(e => e.sourcePort === 'unmapped' || e.targetPort === 'unmapped'));
  const lab = useRef<HTMLElement>(null);
  const handledFocus = useRef(0);
  useEffect(() => {
    if (!linked || busy || !focusCanvas || handledFocus.current === focusCanvas) return;
    handledFocus.current = focusCanvas;
    lab.current?.scrollTo(0, 0);
    if (!incomplete) void validate();
  }, [linked, busy, focusCanvas, incomplete]); // eslint-disable-line react-hooks/exhaustive-deps
  function updateItem(value: Item) {
    if (!doc) return;
    edit({ ...doc, [section]: doc[section].map(x => x.id === selected ? value : x) } as LabDocument);
  }
  async function save() {
    if (!doc) return;
    setBusy(true);
    try { const next = await saveLab(projectId, token, doc); setDoc(next); setDirty(false); setResult(null); setMessage('Composition saved.'); }
    catch (e) { setMessage((e as Error).message); } finally { setBusy(false); }
  }
  async function loadCommerce() {
    if (!doc || !confirm('Replace the current composition draft with the ecommerce reference? Save to apply the replacement.')) return;
    setBusy(true);
    try {
      const profile = await request<LabDocument>('/projects/' + projectId + '/concrete-profile', { token });
      edit({ ...profile, revision: doc.revision });
      setSection('blueprints'); setSelected('storefront');
      setMessage('Ecommerce template loaded. Save composition before building.');
    } catch (e) { setMessage((e as Error).message); } finally { setBusy(false); }
  }
  async function validate() {
    if (!doc || !blueprint) return;
    setBusy(true);
    try { setResult(await validateLab(projectId, token, blueprint.id, doc)); setMessage(''); }
    catch (e) { setMessage((e as Error).message); } finally { setBusy(false); }
  }
  function updateBlueprint(next: LabBlueprint) {
    if (doc) edit({ ...doc, blueprints: doc.blueprints.map(b => b.id === next.id ? next : b) });
  }
  const moduleFor = (id: string) => doc?.modules.find(m => m.id === blueprint?.nodes.find(n => n.id === id)?.moduleId);
  const nodes: Node[] = (blueprint?.nodes ?? []).map(n => ({ id: n.id, position: n.position, data: { label: moduleFor(n.id)?.name ?? 'Missing module' } }));
  const edges: Edge[] = (blueprint?.edges ?? []).map(e => ({ id: e.id, source: e.source, target: e.target, label: e.sourcePort + ' → ' + e.targetPort }));
  function addNode() {
    if (!blueprint || !moduleChoice) return;
    updateBlueprint({ ...blueprint, nodes: [...blueprint.nodes, { id: uid(), moduleId: moduleChoice, position: { x: 50 + (blueprint.nodes.length % 4) * 180, y: 60 + Math.floor(blueprint.nodes.length / 4) * 100 } }] });
  }
  function addEdge() {
    if (!blueprint || !source || !target || source === target || !sourcePort || !targetPort) return;
    updateBlueprint({ ...blueprint, edges: [...blueprint.edges, { id: uid(), source, target, sourcePort, targetPort, ...(driver ? { driverId: driver } : {}) }] });
    setSourcePort(''); setTargetPort(''); setDriver('');
  }
  return <section className={styles.lab} ref={lab}>
    <header className={styles.header}><div><h1>Composition Lab</h1><p>Design and validate abstract integrations without executing code.</p></div>
      <div className={styles.actions}><button className="secondary" disabled={busy} onClick={() => { if (!dirty || confirm('Discard unsaved composition changes?')) void reload(); }}>Reload</button>
      <button className="secondary" disabled={!doc || busy} onClick={() => void loadCommerce()}>Load ecommerce template</button>
      <button disabled={!dirty || busy} onClick={() => void save()}>Save composition</button></div></header>
    {message && <p role="status">{message}</p>}
    {!doc ? <button onClick={() => void reload()}>Load composition</button> : <>
      <nav className={styles.tabs}>{(Object.keys(labels) as Section[]).map(s => <button key={s} className={section === s ? '' : 'secondary'} onClick={() => { setSection(s); setSelected(doc[s][0]?.id ?? ''); setResult(null); }}>{labels[s]} ({doc[s].length})</button>)}</nav>
      <div className={styles.layout} inert={busy}><aside className={styles.list}>
        <button onClick={() => { const next = template(section, doc); edit({ ...doc, [section]: [...doc[section], next] } as LabDocument); setSelected(next.id); }}>+ Add {section === 'modules' ? 'module' : section.slice(0, -1)}</button>
        {doc[section].map(x => <button key={x.id} className={selected === x.id ? '' : 'secondary'} onClick={() => { setSelected(x.id); setResult(null); }}>{section === 'blueprints' && x.id === canvasId ? 'Canvas · ' : ''}{x.name}</button>)}
      </aside><div className={styles.detail}>
      {item && (blueprint ? <>
        <ModuleBuildPanel projectId={projectId} token={token} blueprint={blueprint} doc={doc} dirty={dirty || canvasDirty} onImport={edit} />
        <div className={styles.actions}><h2>{blueprint.name}</h2><button onClick={() => void validate()} disabled={busy || incomplete}>Validate blueprint</button></div>
        {!linked && blueprint.id === 'storefront' && blueprint.nodes.some(n => n.moduleId === 'catalog') &&
          <LocalBuild key={projectId + blueprint.id} projectId={projectId} token={token} concreteId={blueprint.id} disabled={dirty || busy} />}
        {linked ? <p>Saved canvas · revision {canvas?.revision}. Edit the name and connections in Blueprint.
          {canvasDirty && ' Unsaved canvas edits are excluded.'} Save composition to keep your mappings.</p> :
        <label>Blueprint name<input value={blueprint.name} onChange={e => updateBlueprint({ ...blueprint, name: e.target.value })} /></label>}
        {result && <div className={styles.result} role="status"><h3>{result.valid ? 'Validation passed' : 'Validation failed'}</h3>
          {result.diagnostics.map((d, i) => <p key={i}>{d.severity} · {d.code} · {d.message}</p>)}
          {result.plan && <details><summary>Engine handoff preview</summary><pre>{JSON.stringify(result.plan, null, 2)}</pre></details>}
          {result.connections.map(c => <div key={c.edgeId}><strong>{c.edgeId.slice(0, 8)} · {c.status}</strong>{c.driverId && <span> · {doc.drivers.find(d => d.id === c.driverId)?.name ?? c.driverId}</span>}{c.diagnostics.map((d, i) => <p key={i}>{d.message}</p>)}</div>)}</div>}
        <div className={styles.canvas}><ReactFlow key={selected} nodesDraggable={!linked} nodesConnectable={false} nodes={nodes} edges={edges} fitView
          onNodesChange={(changes: NodeChange[]) => {
            if (linked) return;
            const positions = applyNodeChanges(changes.filter(c => c.type === 'position'), nodes);
            if (changes.some(c => c.type === 'position' && c.position)) updateBlueprint({ ...blueprint, nodes: blueprint.nodes.map(n => ({ ...n, position: positions.find(p => p.id === n.id)?.position ?? n.position })) });
          }}><Background /><Controls /></ReactFlow></div>
        {linked ? <>
          {incomplete && <p role="alert">Choose an abstract module for each canvas node and select ports for each connection.</p>}
          {blueprint.nodes.map(n => <label className={styles.row} key={n.id}>
            {canvas?.nodes.find(c => c.id === n.id)?.moduleVersionId} · {n.id.slice(0, 6)}
            <select value={n.moduleId} onChange={e => updateBlueprint({ ...blueprint,
              nodes: blueprint.nodes.map(x => x.id === n.id ? { ...x, moduleId: e.target.value } : x),
              edges: blueprint.edges.map(x => x.source === n.id || x.target === n.id ?
                { ...x, sourcePort: 'unmapped', targetPort: 'unmapped', driverId: undefined } : x) })}>
              <option value="unmapped">Choose module</option>
              {doc.modules.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </label>)}
          {blueprint.edges.map(edge => {
            const change = (patch: Partial<typeof edge>) => updateBlueprint({ ...blueprint,
              edges: blueprint.edges.map(x => x.id === edge.id ? { ...x, ...patch } : x) });
            return <div className={styles.form} key={edge.id}>
              <label>From · {edge.source.slice(0, 6)}<select value={edge.sourcePort} onChange={e => change({ sourcePort: e.target.value })}>
                <option value="unmapped">Provided port</option>
                {moduleFor(edge.source)?.provides.map(p => <option key={p.id}>{p.id}</option>)}</select></label>
              <label>To · {edge.target.slice(0, 6)}<select value={edge.targetPort} onChange={e => change({ targetPort: e.target.value })}>
                <option value="unmapped">Required port</option>
                {moduleFor(edge.target)?.requires.map(p => <option key={p.id}>{p.id}</option>)}</select></label>
              <label>Driver<select value={edge.driverId ?? ''} onChange={e => change({ driverId: e.target.value || undefined })}>
                <option value="">Automatic</option>
                {doc.drivers.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
            </div>;
          })}
        </> : <>
        <div className={styles.form}><label>Module<select aria-label="Module" value={moduleChoice} onChange={e => setModuleChoice(e.target.value)}><option value="">Choose module</option>{doc.modules.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
          <button disabled={!moduleChoice} onClick={addNode}>Add node</button></div>
        <h3>Connections</h3>
        <div className={styles.form}>
          <label>Provider node<select aria-label="Provider node" value={source} onChange={e => { setSource(e.target.value); setSourcePort(''); }}><option value="">Choose node</option>{blueprint.nodes.map(n => <option key={n.id} value={n.id}>{moduleFor(n.id)?.name} · {n.id.slice(0, 5)}</option>)}</select></label>
          <label>Provided port<select aria-label="Provided port" value={sourcePort} onChange={e => setSourcePort(e.target.value)}><option value="">Choose port</option>{moduleFor(source)?.provides.map(p => <option key={p.id} value={p.id}>{p.id} · {p.contractId}</option>)}</select></label>
          <label>Consumer node<select aria-label="Consumer node" value={target} onChange={e => { setTarget(e.target.value); setTargetPort(''); }}><option value="">Choose node</option>{blueprint.nodes.map(n => <option key={n.id} value={n.id}>{moduleFor(n.id)?.name} · {n.id.slice(0, 5)}</option>)}</select></label>
          <label>Required port<select aria-label="Required port" value={targetPort} onChange={e => setTargetPort(e.target.value)}><option value="">Choose port</option>{moduleFor(target)?.requires.map(p => <option key={p.id} value={p.id}>{p.id} · {p.contractId}</option>)}</select></label>
          <label>Driver<select aria-label="Driver" value={driver} onChange={e => setDriver(e.target.value)}><option value="">Automatic</option>{doc.drivers.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
          <button disabled={!sourcePort || !targetPort || source === target} onClick={addEdge}>Connect</button>
        </div>
        {blueprint.edges.map(e => <div className={styles.row} key={e.id}><span>{moduleFor(e.source)?.name} / {e.sourcePort} → {moduleFor(e.target)?.name} / {e.targetPort}</span>
          <button className="secondary" onClick={() => updateBlueprint({ ...blueprint, edges: blueprint.edges.filter(x => x.id !== e.id) })}>Remove</button></div>)}
        {blueprint.nodes.map(n => <div className={styles.row} key={n.id}><span>{moduleFor(n.id)?.name ?? n.moduleId}</span><button className="secondary" onClick={() => updateBlueprint({ ...blueprint, nodes: blueprint.nodes.filter(x => x.id !== n.id), edges: blueprint.edges.filter(e => e.source !== n.id && e.target !== n.id) })}>Remove node</button></div>)}
        </>}
        {!linked && <details><summary>Blueprint JSON</summary><JsonEditor item={blueprint} section="blueprints" onApply={v => updateItem(v)} /></details>}
      </> : <>
        <h2>{item.name}</h2><p>Define metadata for this {section.slice(0, -1)}. Keep its ID stable. Apply changes before saving.</p>
        {section !== 'blueprints' && <MetadataFields key={item.id} section={section} item={item as Contract | Driver | AbstractModule} doc={doc} onChange={updateItem} />}
        <details><summary>Advanced metadata JSON</summary><JsonEditor key={item.id} item={item} section={section} onApply={updateItem} /></details>
      </>)}
      {item && !linked && <button className="secondary" onClick={() => {
        if (!confirm('Remove this item? References may need updating.')) return;
        edit({ ...doc, [section]: doc[section].filter(x => x.id !== selected) } as LabDocument); setSelected('');
      }}>Delete selected item</button>}
      </div></div>
    </>}
  </section>;
}
