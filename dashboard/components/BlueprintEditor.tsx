'use client';

import { useCallback, useEffect, useState } from 'react';
import { ReactFlow, Background, Controls, applyNodeChanges, applyEdgeChanges, addEdge, type Node, type Edge, type Connection, type NodeChange, type EdgeChange } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import styles from './BlueprintEditor.module.css';
import { request, ApiError, type Blueprint } from '../lib/api';
import { validateBlueprint, removeNode } from '../lib/blueprint';
import { fetchCatalog, type CatalogModule } from '../lib/catalog';

type FlowNode = Node<{ label: string; moduleVersionId: string; config: Record<string, unknown> }>;

function toFlow(document: Blueprint): FlowNode[] {
  return document.nodes.map(n => ({ id: n.id, position: n.position, data: { label: n.moduleVersionId, moduleVersionId: n.moduleVersionId, config: n.config } }));
}

function toDocument(revision: number, nodes: FlowNode[], edges: Edge[]): Blueprint {
  return {
    revision,
    nodes: nodes.map(n => ({ id: n.id, position: n.position, moduleVersionId: n.data.moduleVersionId, config: n.data.config })),
    edges: edges.map(e => ({ id: e.id, source: e.source, target: e.target })),
  };
}

export function BlueprintEditor({ projectId, token }: { projectId: string; token: string }) {
  const [nodes, setNodes] = useState<FlowNode[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [conflict, setConflict] = useState(false);
  const [moduleId, setModuleId] = useState('');
  const [catalog, setCatalog] = useState<CatalogModule[]>([]);
  const [catalogError, setCatalogError] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [configText, setConfigText] = useState('{}');
  const [source, setSource] = useState('');
  const [target, setTarget] = useState('');
  const [dirty, setDirty] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const doc = await request<Blueprint>('/projects/' + projectId + '/blueprint', { token });
      setNodes(toFlow(doc)); setEdges(doc.edges); setRevision(doc.revision);
      setSelected(null); setDirty(false); setConflict(false); setMessage('');
    } catch (e) { setMessage((e as Error).message); }
    finally { setLoading(false); }
  }, [projectId, token]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    let active = true;
    fetchCatalog(token).then(items => { if (active) { setCatalog(items); setCatalogError(''); } })
      .catch(() => { if (active) setCatalogError('ModuleHub catalog unavailable. Existing modules remain editable.'); });
    return () => { active = false; };
  }, [token]);

  const changeNodes = useCallback((changes: NodeChange<FlowNode>[]) => {
    setNodes(current => applyNodeChanges(changes, current));
    if (changes.some(c => c.type !== 'select' && c.type !== 'dimensions')) setDirty(true);
  }, []);
  const changeEdges = useCallback((changes: EdgeChange[]) => {
    setEdges(current => applyEdgeChanges(changes, current));
    if (changes.some(c => c.type !== 'select')) setDirty(true);
  }, []);

  function connect(connection: Connection) {
    if (!connection.source || !connection.target || connection.source === connection.target ||
        edges.some(e => e.source === connection.source && e.target === connection.target)) {
      setMessage('Choose two different modules without an existing connection.'); return;
    }
    setEdges(current => addEdge({ ...connection, id: crypto.randomUUID() }, current));
    setDirty(true); setMessage('');
  }

  function addModule() {
    const id = moduleId.trim();
    if (!id) return;
    const entry = catalog.find(item => item.versionId === id);
    setNodes(current => [...current, { id: crypto.randomUUID(), position: { x: 70 + (current.length % 4) * 150, y: 70 + Math.floor(current.length / 4) * 100 }, data: { label: entry ? entry.name + ' ' + entry.version : id, moduleVersionId: id, config: {} } }]);
    setModuleId(''); setDirty(true); setMessage('');
  }

  function selectNode(id: string) {
    const node = nodes.find(n => n.id === id);
    if (!node) return;
    setSelected(id); setConfigText(JSON.stringify(node.data.config, null, 2));
  }

  function applyConfig() {
    try {
      const config: unknown = JSON.parse(configText);
      if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('Configuration must be a JSON object.');
      setNodes(current => current.map(n => n.id === selected ? { ...n, data: { ...n.data, config: config as Record<string, unknown> } } : n));
      setDirty(true); setMessage('Configuration applied.');
    } catch (e) { setMessage((e as Error).message); }
  }

  function deleteSelected() {
    if (!selected) return;
    const doc = removeNode(toDocument(revision, nodes, edges), selected);
    setNodes(toFlow(doc)); setEdges(doc.edges); setSelected(null); setDirty(true);
  }

  async function save() {
    const doc = toDocument(revision, nodes, edges);
    const errors = validateBlueprint(doc.nodes, doc.edges);
    if (errors.length) { setMessage(errors.join(' ')); return; }
    setSaving(true); setMessage('');
    try {
      const saved = await request<Blueprint>('/projects/' + projectId + '/blueprint', { method: 'PUT', token, body: doc });
      setRevision(saved.revision); setDirty(false); setConflict(false); setMessage('Blueprint saved.');
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) { setConflict(true); setMessage('This blueprint changed elsewhere. Reload to discard local edits and load the latest revision.'); }
      else setMessage((e as Error).message);
    } finally { setSaving(false); }
  }

  function reload() {
    if (!dirty || confirm('Discard unsaved blueprint changes and reload?')) void load();
  }

  if (loading) return <p>Loading blueprint…</p>;
  return <section className={styles.editor} aria-label="Blueprint editor">
    <div className={styles.toolbar}>
      <strong>Blueprint · revision {revision}{dirty ? ' · unsaved' : ''}</strong>
      <button onClick={save} disabled={!dirty || saving || conflict}>{saving ? 'Saving…' : 'Save blueprint'}</button>
      <button className="secondary" onClick={reload} disabled={saving}>Reload</button>
    </div>
    {message && <p role="status">{message}</p>}
    <div className={styles.toolbar}>
      <label>Module version <select value={moduleId} onChange={e => setModuleId(e.target.value)}>
        <option value="">Select a module</option>
        {catalog.map(item => <option key={item.versionId} value={item.versionId}>{item.name} {item.version}</option>)}
      </select></label>
      <button onClick={addModule} disabled={!moduleId.trim()}>Add module</button>
    </div>
    {catalogError && <p role="status">{catalogError}</p>}
    {process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_USE_CATALOG_FIXTURE === 'true' && <p>Development catalog fixture enabled.</p>}
    <div className={styles.canvas}>
      <ReactFlow nodes={nodes} edges={edges} onNodesChange={changeNodes} onEdgesChange={changeEdges}
        onConnect={connect} onNodeClick={(_, node) => selectNode(node.id)} fitView deleteKeyCode={null}>
        <Background /><Controls />
      </ReactFlow>
    </div>
    <div className={styles.toolbar}>
      <label>From <select value={source} onChange={e => setSource(e.target.value)}><option value="">Select module</option>{nodes.map(n => <option key={n.id} value={n.id}>{n.data.label} ({n.id.slice(0, 6)})</option>)}</select></label>
      <label>To <select value={target} onChange={e => setTarget(e.target.value)}><option value="">Select module</option>{nodes.map(n => <option key={n.id} value={n.id}>{n.data.label} ({n.id.slice(0, 6)})</option>)}</select></label>
      <button disabled={!source || !target} onClick={() => connect({ source, target, sourceHandle: null, targetHandle: null })}>Connect</button>
    </div>
    <div className={styles.toolbar}>
      <label>Selected module <select value={selected ?? ''} onChange={e => e.target.value ? selectNode(e.target.value) : setSelected(null)}>
        <option value="">Select module</option>{nodes.map(n => <option key={n.id} value={n.id}>{n.data.label} ({n.id.slice(0, 6)})</option>)}
      </select></label>
      {selected && <><label>Configuration (JSON)<textarea value={configText} onChange={e => setConfigText(e.target.value)} /></label>
        <button onClick={applyConfig}>Apply configuration</button><button className="secondary" onClick={deleteSelected}>Remove module</button></>}
    </div>
    {edges.length > 0 && <ul aria-label="Connections">{edges.map(e => <li key={e.id}>
      {nodes.find(n => n.id === e.source)?.data.label} → {nodes.find(n => n.id === e.target)?.data.label}{' '}
      <button className="secondary" onClick={() => { setEdges(current => current.filter(edge => edge.id !== e.id)); setDirty(true); }}>Remove connection</button>
    </li>)}</ul>}
  </section>;
}
