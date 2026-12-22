'use client';

import { useEffect, useRef, useState } from 'react';
import { ReactFlow, Background, Controls, MarkerType, type NodeChange, type Node, type Edge, applyNodeChanges } from '@xyflow/react';
import { loadLab, saveLab, validateLab, uid, type LabDocument, type LabValidation, type LabBlueprint, type Contract, type Driver, type AbstractModule, type Port, type Diagnostic } from '../lib/composition';
import type { Blueprint } from '../lib/api';
import { canvasId, projectCanvas } from '../lib/canvas-composition';
import type { CatalogModule } from '../lib/catalog';
import { labNodeNames, labPortName, readableDiagnostic } from '../lib/lab-labels';
import styles from './CompositionLab.module.css';
import { MetadataFields } from './MetadataFields';
import { ModuleBuildPanel } from './ModuleBuildPanel';
import { LocalBuild } from './LocalBuild';
import { request } from '../lib/api';

type Section = 'contracts' | 'drivers' | 'modules' | 'blueprints';
type Item = Contract | Driver | AbstractModule | LabBlueprint;
const labels: Record<Section, string> = { contracts: 'Contracts', drivers: 'Drivers', modules: 'Module profiles', blueprints: 'Blueprints' };
const connectionStatus = { direct: 'Compatible', driver: 'Compatible with a driver', rejected: 'Needs attention' };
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

export function CompositionLab({
  projectId, token, onDirtyChange, canvas, focusCanvas, canvasDirty, canvasNodeNames,
  canvasNodeVersions, canvasBuildBlockers, catalog, onOpenBlueprint,
}: {
  canvas?: Blueprint; focusCanvas: number; canvasDirty: boolean; projectId: string; token: string; onDirtyChange: (dirty: boolean) => void;
  catalog?: readonly CatalogModule[]; canvasNodeNames?: ReadonlyMap<string, string>; canvasNodeVersions?: ReadonlyMap<string, string>;
  canvasBuildBlockers?: readonly string[]; onOpenBlueprint?: () => void;
}) {
  const [stored, setDoc] = useState<LabDocument | null>(null);
  const doc = stored ? { ...stored, blueprints: [
    ...(canvas?.revision ? [projectCanvas(canvas, stored, catalog)] : []), ...stored.blueprints.filter(b => b.id !== canvasId),
  ] } : stored;
  const [section, setSection] = useState<Section>('blueprints');
  const [selected, setSelected] = useState(canvasId);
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
    try { const next = await loadLab(projectId, token); setDoc(next); setSelected(canvasId); setSection('blueprints'); setDirty(false); setResult(null); setMessage(''); }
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
  const savedView = section === 'blueprints' && selected === canvasId;
  const pendingModules = blueprint?.nodes.filter(n => !doc?.modules.some(m => m.id === n.moduleId)) ?? [];
  const pendingConnections = blueprint?.edges.filter(e => e.sourcePort === 'unmapped' || e.targetPort === 'unmapped') ?? [];
  const incomplete = linked && (pendingModules.length > 0 || pendingConnections.length > 0);
  const lab = useRef<HTMLElement>(null);
  const handledFocus = useRef(0);
  useEffect(() => {
    if (!linked || busy || !focusCanvas || handledFocus.current === focusCanvas) return;
    handledFocus.current = focusCanvas;
    lab.current?.scrollTo(0, 0);
    if (!incomplete && blueprint?.nodes.length) void validate();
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
  function choose(section: Section, id: string) {
    setSection(section); setSelected(id); setResult(null); setMessage('');
    setModuleChoice(''); setSource(''); setTarget(''); setSourcePort(''); setTargetPort(''); setDriver('');
  }
  const moduleFor = (id: string) => doc?.modules.find(m => m.id === blueprint?.nodes.find(n => n.id === id)?.moduleId);
  const nodeNames = labNodeNames(blueprint, doc?.modules ?? [], linked ? canvasNodeNames : undefined);
  const nodeName = (id: string) => nodeNames.get(id) ?? 'Unavailable module';
  const portName = (portId: string, ports: Port[]) => {
    const port = ports.find(item => item.id === portId);
    return port ? labPortName(port, doc?.contracts ?? []) : 'Choose port';
  };
  const portOptions = (ports: Port[] | undefined) => {
    const labels = ports?.map(port => labPortName(port, doc?.contracts ?? [])) ?? [];
    return ports?.map((port, index) => <option key={port.id} value={port.id}>
      {labels[index]}{labels.indexOf(labels[index]) !== labels.lastIndexOf(labels[index]) && ' · port ' + (index + 1)}
    </option>);
  };
  const diagnosticText = (diagnostic: Diagnostic) => {
    if (diagnostic.code === 'MODULE_UNKNOWN') return 'Choose a module profile for this node.';
    if (diagnostic.code === 'REQUIRED_PORT_MISSING' && diagnostic.nodeId && diagnostic.portId) {
      const port = moduleFor(diagnostic.nodeId)?.requires.find(item => item.id === diagnostic.portId);
      if (port) return 'Connect the required port ' + labPortName(port, doc?.contracts ?? []) + '.';
    }
    return readableDiagnostic(diagnostic.message);
  };
  const connectionName = (edgeId: string) => {
    const edge = blueprint?.edges.find(item => item.id === edgeId);
    return edge ? nodeName(edge.source) + ' → ' + nodeName(edge.target) : 'Unidentified connection';
  };
  const nodes: Node[] = (blueprint?.nodes ?? []).map(n => ({ id: n.id, position: n.position, ariaLabel: nodeName(n.id), data: { label: nodeName(n.id) } }));
  const edges: Edge[] = (blueprint?.edges ?? []).map(e => ({ id: e.id, source: e.source, target: e.target,
    ariaLabel: connectionName(e.id),
    label: e.sourcePort === 'unmapped' || e.targetPort === 'unmapped' ? 'Choose ports' : undefined,
    markerEnd: { type: MarkerType.ArrowClosed, color: '#b1a2ff' }, style: { stroke: '#b1a2ff', strokeWidth: 2 } }));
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
    <header className={styles.header}>
      <div>
        <h1>Composition Lab</h1>
        <p>Check how the modules on your Blueprint connect and review what needs attention before a build.</p>
      </div>
      <div className={styles.actions}>
        <button className="secondary" disabled={busy} onClick={() => { if (!dirty || confirm('Discard unsaved composition changes?')) void reload(); }}>Reload</button>
        <button disabled={!dirty || busy} onClick={() => void save()}>Save composition</button>
      </div>
    </header>
    {message && <p className={styles.notice} role="status">{readableDiagnostic(message)}</p>}
    {!doc ? <button onClick={() => void reload()}>Load composition</button> : <>
      <nav className={styles.tabs} aria-label="Composition Lab views">
        <button className={savedView ? '' : 'secondary'} aria-pressed={savedView} onClick={() => choose('blueprints', canvasId)}>Saved Blueprint</button>
        <details className={styles.advanced}>
          <summary>Advanced</summary>
          <div className={styles.actions}>
            {(Object.keys(labels) as Section[]).map(s => <button key={s} className={section === s && !savedView ? '' : 'secondary'}
              onClick={() => choose(s, doc[s].find(x => x.id !== canvasId)?.id ?? '')}>
              {s === 'blueprints' ? 'Lab drafts' : labels[s]}
            </button>)}
            <button className="secondary" disabled={busy} onClick={() => void loadCommerce()}>Load ecommerce template</button>
          </div>
        </details>
      </nav>
      <div className={styles.layout + (savedView ? ' ' + styles.single : '')} inert={busy}>
      {!savedView && <aside className={styles.list}>
        <button onClick={() => {
          const next = template(section, doc);
          edit({ ...doc, [section]: [...doc[section], next] } as LabDocument);
          choose(section, next.id);
        }}>+ Add {section === 'modules' ? 'module profile' : section === 'blueprints' ? 'draft' : section.slice(0, -1)}</button>
        {doc[section].filter(x => x.id !== canvasId).map(x => <button key={x.id} className={selected === x.id ? '' : 'secondary'}
          onClick={() => choose(section, x.id)}>{x.name}</button>)}
      </aside>}
      <div className={styles.detail}>
      {savedView && !blueprint && <div className={styles.step}>
        <h2>Save a Blueprint to check its connections</h2>
        <p>Add modules and connect them on Blueprint, then use Check connections to bring the saved layout into the lab.</p>
        {onOpenBlueprint && <button className="secondary" onClick={onOpenBlueprint}>Open Blueprint</button>}
      </div>}
      {item && (blueprint ? <>
        <div className={styles.actions}><h2>{blueprint.name}</h2>
          <button onClick={() => void validate()} disabled={busy || incomplete || !blueprint.nodes.length}>Check compatibility</button>
        </div>
        {!linked && blueprint.id === 'storefront' && blueprint.nodes.some(n => n.moduleId === 'catalog') &&
          <LocalBuild key={projectId + blueprint.id} projectId={projectId} token={token} concreteId={blueprint.id} disabled={dirty || busy} />}
        {linked ? <div className={styles.actions}>
          <p>Saved Blueprint · revision {canvas?.revision}{canvasDirty ? ' · Newer edits in Blueprint are unsaved' : ''}</p>
          {onOpenBlueprint && <button className="secondary" onClick={onOpenBlueprint}>Open Blueprint</button>}
        </div> :
        <label>Blueprint name<input value={blueprint.name} onChange={e => updateBlueprint({ ...blueprint, name: e.target.value })} /></label>}
        {result && <div className={styles.result}>
          <h3 role="status">{result.valid ? 'Connections passed the compatibility check' : 'Some connections need attention'}</h3>
          {result.diagnostics.filter(d => !d.edgeId).map((d, i) => <p key={i}>
            {d.nodeId && <strong>{nodeNames.get(d.nodeId) ?? doc.modules.find(m => m.id === d.nodeId)?.name ?? 'Module profile'}{' '}</strong>}
            {diagnosticText(d)}
          </p>)}
          {result.connections.map((c, index) => <div className={styles.connectionResult} key={c.edgeId + index}>
            <strong>{connectionName(c.edgeId)}</strong>
            <span>{connectionStatus[c.status]}{c.driverId && ' · ' + (doc.drivers.find(d => d.id === c.driverId)?.name ?? 'Driver unavailable')}</span>
            {c.diagnostics.map((d, i) => <p key={i}>{readableDiagnostic(d.message)}</p>)}
          </div>)}
          <details><summary>Technical check details</summary><pre>{JSON.stringify(result, null, 2)}</pre></details>
        </div>}
        {!blueprint.nodes.length && <div className={styles.step}>
          <h3>Add modules to get started</h3>
          <p>{linked ? 'Return to Blueprint to add modules and draw connections.' : 'Choose a module profile below to add it to this draft.'}</p>
        </div>}
        {blueprint.nodes.length > 0 && <div className={styles.canvas}><ReactFlow key={selected} nodesDraggable={!linked} nodesConnectable={false} nodes={nodes} edges={edges} fitView
          onNodesChange={(changes: NodeChange[]) => {
            if (linked) return;
            const positions = applyNodeChanges(changes.filter(c => c.type === 'position'), nodes);
            if (changes.some(c => c.type === 'position' && c.position)) updateBlueprint({ ...blueprint, nodes: blueprint.nodes.map(n => ({ ...n, position: positions.find(p => p.id === n.id)?.position ?? n.position })) });
          }}><Background /><Controls /></ReactFlow></div>}
        {linked ? blueprint.nodes.length > 0 && <>
          <section className={styles.step} aria-label="Module profiles">
            <h3>Review modules</h3>
            <p>A module profile describes what the module provides and what it needs from other modules.</p>
            {pendingModules.length > 0 && <p>Choose a version on Blueprint for each unfinished module. For your selected uploads, import any missing profiles in Build setup.</p>}
            {blueprint.nodes.map(n => {
              const pinned = canvasNodeVersions?.get(n.id);
              const profile = moduleFor(n.id);
              if (pinned) return <div className={styles.row} key={n.id}>
                <strong>{nodeName(n.id)}</strong>
                <span>{profile?.name ?? 'Import the selected version’s profile in Build setup'}</span>
              </div>;
              return <label className={styles.row} key={n.id}>
                <span>{nodeName(n.id)}</span>
                <select aria-label={'Profile for ' + nodeName(n.id)} value={n.moduleId} onChange={e => updateBlueprint({ ...blueprint,
                  nodes: blueprint.nodes.map(x => x.id === n.id ? { ...x, moduleId: e.target.value } : x),
                  edges: blueprint.edges.map(x => x.source === n.id || x.target === n.id ?
                    { ...x, sourcePort: 'unmapped', targetPort: 'unmapped', driverId: undefined } : x) })}>
                  <option value="unmapped">Choose a profile for design checks</option>
                  {doc.modules.map(m => <option key={m.id} value={m.id}>{m.name} · version {m.version}</option>)}
                </select>
              </label>;
            })}
          </section>
          {blueprint.edges.length > 0 && <section className={styles.step} aria-label="Connection ports">
          <h3>Review connections</h3>
          <p>Bindings saved in Blueprint appear here. For older connections, choose the provided and required ports here or bind them in Blueprint.</p>
          {pendingConnections.length > 0 && <p><strong>{pendingConnections.length} {pendingConnections.length === 1 ? 'connection needs' : 'connections need'} ports.</strong></p>}
          {blueprint.edges.map(edge => {
            const change = (patch: Partial<typeof edge>) => updateBlueprint({ ...blueprint,
              edges: blueprint.edges.map(x => x.id === edge.id ? { ...x, ...patch } : x) });
            const provider = moduleFor(edge.source);
            const consumer = moduleFor(edge.target);
            const canvasEdge = canvas?.edges.find(item => item.id === edge.id);
            const boundInCanvas = !!(canvasEdge?.sourcePort && canvasEdge.targetPort);
            return <div className={styles.connection} key={edge.id}>
              <h4>{connectionName(edge.id)}</h4>
              {boundInCanvas && <p>Bound in Blueprint</p>}
              <div className={styles.form}>
              <label>Provided by {nodeName(edge.source)}<select value={edge.sourcePort} disabled={boundInCanvas || !provider?.provides.length} onChange={e => change({ sourcePort: e.target.value })}>
                <option value="unmapped">Provided port</option>
                {boundInCanvas && !provider?.provides.some(port => port.id === edge.sourcePort) && <option value={edge.sourcePort}>{edge.sourcePort}</option>}
                {portOptions(provider?.provides)}</select></label>
              <label>Required by {nodeName(edge.target)}<select value={edge.targetPort} disabled={boundInCanvas || !consumer?.requires.length} onChange={e => change({ targetPort: e.target.value })}>
                <option value="unmapped">Required port</option>
                {boundInCanvas && !consumer?.requires.some(port => port.id === edge.targetPort) && <option value={edge.targetPort}>{edge.targetPort}</option>}
                {portOptions(consumer?.requires)}</select></label>
              </div>
              {!boundInCanvas && <details>
                <summary>Driver</summary>
                <label>Driver<select value={edge.driverId ?? ''} onChange={e => change({ driverId: e.target.value || undefined })}>
                <option value="">Automatic</option>
                {doc.drivers.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
              </details>}
            </div>;
          })}
          </section>}
        </> : <>
        <div className={styles.form}><label>Module profile<select aria-label="Module profile" value={moduleChoice} onChange={e => setModuleChoice(e.target.value)}><option value="">Choose module profile</option>{doc.modules.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
          <button disabled={!moduleChoice} onClick={addNode}>Add node</button></div>
        <h3>Connections</h3>
        <div className={styles.form}>
          <label>Provider node<select aria-label="Provider node" value={source} onChange={e => { setSource(e.target.value); setSourcePort(''); }}><option value="">Choose node</option>{blueprint.nodes.map(n => <option key={n.id} value={n.id}>{nodeName(n.id)}</option>)}</select></label>
          <label>Provided port<select aria-label="Provided port" value={sourcePort} onChange={e => setSourcePort(e.target.value)}><option value="">Choose port</option>{portOptions(moduleFor(source)?.provides)}</select></label>
          <label>Consumer node<select aria-label="Consumer node" value={target} onChange={e => { setTarget(e.target.value); setTargetPort(''); }}><option value="">Choose node</option>{blueprint.nodes.map(n => <option key={n.id} value={n.id}>{nodeName(n.id)}</option>)}</select></label>
          <label>Required port<select aria-label="Required port" value={targetPort} onChange={e => setTargetPort(e.target.value)}><option value="">Choose port</option>{portOptions(moduleFor(target)?.requires)}</select></label>
          <label>Driver<select aria-label="Driver" value={driver} onChange={e => setDriver(e.target.value)}><option value="">Automatic</option>{doc.drivers.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
          <button disabled={!sourcePort || !targetPort || source === target} onClick={addEdge}>Connect</button>
        </div>
        {blueprint.edges.map(e => <div className={styles.row} key={e.id}>
          <span>{connectionName(e.id)} · {portName(e.sourcePort, moduleFor(e.source)?.provides ?? [])} → {portName(e.targetPort, moduleFor(e.target)?.requires ?? [])}</span>
          <button className="secondary" onClick={() => updateBlueprint({ ...blueprint, edges: blueprint.edges.filter(x => x.id !== e.id) })}>Remove</button></div>)}
        {blueprint.nodes.map(n => <div className={styles.row} key={n.id}><span>{nodeName(n.id)}</span><button className="secondary" onClick={() => updateBlueprint({ ...blueprint, nodes: blueprint.nodes.filter(x => x.id !== n.id), edges: blueprint.edges.filter(e => e.source !== n.id && e.target !== n.id) })}>Remove node</button></div>)}
        </>}
        {blueprint.nodes.length > 0 && <details className={styles.step}>
          <summary>Build setup</summary>
          <ModuleBuildPanel key={blueprint.id} projectId={projectId} token={token} blueprint={blueprint} doc={doc}
            dirty={dirty || !!linked && canvasDirty} onImport={edit} nodeNames={nodeNames} catalog={catalog}
            pinnedVersions={linked ? canvasNodeVersions : undefined} blockers={linked ? canvasBuildBlockers : undefined} />
        </details>}
        <details className={styles.step}>
          <summary>Technical Blueprint details</summary>
          {linked ? <pre>{JSON.stringify({ nodes: blueprint.nodes.map(node => ({
            name: nodeName(node.id), nodeId: node.id, profileId: node.moduleId,
            moduleVersionId: canvas?.nodes.find(saved => saved.id === node.id)?.moduleVersionId,
          })), connections: blueprint.edges }, null, 2)}</pre> : <JsonEditor item={blueprint} section="blueprints" onApply={v => updateItem(v)} />}
        </details>
      </> : <>
        <h2>{item.name}</h2><p>{section === 'modules'
          ? 'A profile records the ports a module provides and requires. It can describe a design example or come from a ModuleHub manifest. Its package stays in ModuleHub.'
          : section === 'contracts'
            ? 'A contract defines the version, allowed bindings and capabilities for a port.'
            : 'A driver profile describes a supported binding for a consumer runtime.'}</p>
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
