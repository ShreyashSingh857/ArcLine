'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ReactFlow, Background, BackgroundVariant, Controls, MiniMap, Handle, Position, NodeToolbar, MarkerType,
  applyNodeChanges, applyEdgeChanges, type Node, type Edge, type Connection, type NodeChange,
  type EdgeChange, type ReactFlowInstance, type NodeProps } from '@xyflow/react';
import { request, ApiError, type Blueprint, type BlueprintEdge, type BlueprintCompatibility } from '../lib/api';
import { findOpenPosition, validateBlueprint } from '../lib/blueprint';
import { categories, filterCatalog, latestCatalog, moduleCategory, moduleOrigin,
  type CatalogModule, type ModuleOrigin } from '../lib/catalog';
import { fitsNodeRole, labelNodes, nodeRole, nodeRoles, nodeSettings, roleVersionId, type NodeRole } from '../lib/node-roles';
import { suggestPortBinding } from '../lib/module-compatibility';
import { WorkspaceIcon } from './WorkspaceIcon';
import { ModuleConfiguration } from './ModuleConfiguration';
import { ModuleDetails, PortList } from './ModuleDetails';
import { DashboardNodeSettings } from './DashboardNodeSettings';
import { PostgresNodeSettings } from './PostgresNodeSettings';
import { LocalBuild } from './LocalBuild';
import { CompositePublisher } from './CompositePublisher';
import { ModuleAuthor } from './ModuleAuthor';
import styles from './BlueprintEditor.module.css';

type ModuleData = { label: string; moduleVersionId: string; config: Record<string, unknown>;
  category: string; implementation?: string; inspect?: () => void; duplicate?: () => void; remove?: () => void };
type FlowNode = Node<ModuleData>;
type FlowEdge = Edge & Pick<BlueprintEdge, 'sourcePort' | 'targetPort'>;
const compatibilityLabels = { compatible: 'Compatible', 'needs-adapter': 'Needs an adapter',
  incompatible: 'Incompatible', unbound: 'Ports needed' } as const;
const statusColors = { compatible: '#83d9af', 'needs-adapter': '#f1c572', incompatible: '#ff909c', unbound: '#b1a2ff' } as const;
const edgeBindingKey = (source: string, target: string) => JSON.stringify([source, target]);

function ModuleNode({ data, selected }: NodeProps<FlowNode>) {
  return <>
    <NodeToolbar isVisible={selected} className={styles.nodeTools}>
      <button className="nodrag" onClick={data.inspect}>Settings</button>
      <button className="nodrag" onClick={data.duplicate}>Duplicate</button>
      <button className="nodrag" onClick={data.remove}>Remove</button>
    </NodeToolbar>
    <div className={styles.node + ' ' + (selected ? styles.selectedNode : '')} data-category={data.category}>
      <Handle type="target" position={Position.Left} title="Requires a capability" />
      <span className={styles.nodeIcon}><WorkspaceIcon name={data.category === 'Database' ? 'database' : 'box'} /></span>
      <div><small>{data.category}</small><strong>{data.label}</strong>{data.implementation && <small>{data.implementation}</small>}</div>
      <Handle type="source" position={Position.Right} title="Provides a capability" />
    </div>
  </>;
}
const nodeTypes = { module: ModuleNode };
const PAGE_SIZE = 6;

type EditorProps = {
  projectId: string; token: string; viewerId: string; catalog: CatalogModule[]; catalogError: string;
  onModuleUploaded: (module: CatalogModule) => void; onOpenDataDesigner: () => void; dataModelRefreshKey: number;
  onSaved: (doc: Blueprint) => void; compact?: boolean; onDirtyChange?: (dirty: boolean) => void;
};

export function BlueprintEditor({ projectId, token, viewerId, catalog, catalogError, onModuleUploaded, onOpenDataDesigner,
  dataModelRefreshKey, compact = false, onDirtyChange, onSaved }: EditorProps) {
  const [name, setName] = useState('Main blueprint');
  const [nodes, setNodes] = useState<FlowNode[]>([]);
  const [edges, setEdges] = useState<FlowEdge[]>([]);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [message, setMessage] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [edgeId, setEdgeId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [origin, setOrigin] = useState<ModuleOrigin | ''>('');
  const [olderVersions, setOlderVersions] = useState(false);
  const [kind, setKind] = useState('');
  const [page, setPage] = useState(0);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; node?: string } | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [fallbackFullscreen, setFallbackFullscreen] = useState(false);
  const [compatibility, setCompatibility] = useState<BlueprintCompatibility>();
  const [compatibilityError, setCompatibilityError] = useState('');
  const [checkAttempt, setCheckAttempt] = useState(0);
  const editor = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const flow = useRef<ReactFlowInstance<FlowNode, Edge> | null>(null);
  const insertion = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => {
    const changed = () => { setFullscreen(document.fullscreenElement === editor.current); };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFallbackFullscreen(false);
    };
    document.addEventListener('fullscreenchange', changed);
    window.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('fullscreenchange', changed);
      window.removeEventListener('keydown', escape);
    };
  }, []);
  async function toggleFullscreen() {
    if (fallbackFullscreen) { setFallbackFullscreen(false); return; }
    if (document.fullscreenElement === editor.current) {
      try { await document.exitFullscreen(); } catch { setFullscreen(false); }
      return;
    }
    try {
      if (!editor.current?.requestFullscreen) throw new Error('Fullscreen unavailable');
      await editor.current.requestFullscreen();
    } catch { setFallbackFullscreen(true); }
  }

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const doc = await request<Blueprint>('/projects/' + projectId + '/blueprint', { token });
      setName(doc.name ?? 'Main blueprint');
      onSaved(doc);
      setNodes(doc.nodes.map(n => ({ id: n.id, type: 'module', position: n.position,
        data: { label: n.moduleVersionId, moduleVersionId: n.moduleVersionId, config: n.config, category: 'Other' } })));
      setEdges(doc.edges); setRevision(doc.revision); setSelected(null); setEdgeId(null);
      setDirty(false); setConflict(false); setMessage('');
    } catch (e) { setMessage((e as Error).message); }
    finally { setLoading(false); }
  }, [projectId, token, onSaved]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    setCompatibility(undefined);
    setCompatibilityError('');
    if (!revision || loading || dirty) return;
    let active = true;
    request<BlueprintCompatibility>('/projects/' + projectId + '/blueprint/compatibility', { token })
      .then(result => {
        if (!active) return;
        if (result.revision === revision) setCompatibility(result);
        else setCompatibilityError('Blueprint changed elsewhere. Reload it to check the current revision.');
      })
      .catch(e => { if (active) setCompatibilityError((e as Error).message); });
    return () => { active = false; };
  }, [projectId, token, revision, loading, dirty, checkAttempt]);
  useEffect(() => {
    if (compact) { setInspectorOpen(false); setLibraryOpen(false); }
  }, [compact]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener('click', close);
    window.addEventListener('keydown', close);
    return () => { window.removeEventListener('click', close); window.removeEventListener('keydown', close); };
  }, [menu]);

  const filtered = useMemo(() => filterCatalog(olderVersions ? catalog : latestCatalog(catalog), query, category, origin)
    .filter(item => !kind || (item.manifest?.kind ?? 'module') === kind), [catalog, query, category, origin, olderVersions, kind]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages - 1);
  const selectedNode = nodes.find(n => n.id === selected);
  const selectedModule = catalog.find(m => m.versionId === selectedNode?.data.moduleVersionId);
  const postgresProvider = selectedModule?.manifest?.provides.some(port => port.contractId === 'sql.postgres');
  const postgresConnector = !!postgresProvider && !!selectedModule?.manifest?.requires.some(port => port.contractId === 'sql.postgres');
  const selectedRole = selectedNode && nodeRole(selectedNode.data);
  const implementations = selectedRole ? catalog.filter(item => fitsNodeRole(item, selectedRole)) : [];
  const labels = labelNodes(nodes.map(n => ({ id: n.id, position: n.position, moduleVersionId: n.data.moduleVersionId, config: n.data.config })), catalog);
  const selectedEdge = edges.find(edge => edge.id === edgeId);
  const describeNode = (id: string | undefined) => {
    const node = nodes.find(n => n.id === id);
    const module = catalog.find(item => item.versionId === node?.data.moduleVersionId);
    return { name: id ? labels.get(id) ?? 'Unavailable module' : 'Unavailable module', module };
  };
  const provider = describeNode(selectedEdge?.source);
  const consumer = describeNode(selectedEdge?.target);
  const edgeResults = new Map(!dirty && compatibility?.revision === revision
    ? compatibility.edges.map(result => [result.edgeId, result]) : []);
  const selectedResult = edgeId ? edgeResults.get(edgeId) : undefined;
  const availablePorts = (targetId: string, skipEdge?: string) => {
    const used = new Set(edges.filter(edge => edge.target === targetId && edge.id !== skipEdge).map(edge => edge.targetPort));
    return (describeNode(targetId).module?.manifest?.requires ?? []).filter(port => !used.has(port.id));
  };
  const availableProvided = provider.module?.manifest?.provides ?? [];
  const availableRequired = selectedEdge ? availablePorts(selectedEdge.target, selectedEdge.id) : [];
  const bindings = availableProvided.flatMap(offer => availableRequired.map(need => ({
    key: edgeBindingKey(offer.id, need.id), offer, need,
  })));
  const chosenBinding = selectedEdge?.sourcePort && selectedEdge.targetPort
    ? edgeBindingKey(selectedEdge.sourcePort, selectedEdge.targetPort) : '';
  const proposal = !chosenBinding && suggestPortBinding(availableProvided, availableRequired);
  function inspectEdge(id: string) {
    setEdgeId(id); setSelected(null); setInspectorOpen(true);
  }
  function updateBinding(id: string, binding?: Pick<BlueprintEdge, 'sourcePort' | 'targetPort'>) {
    const edge = edges.find(item => item.id === id);
    if (!binding && edge && edges.some(item => item.id !== id && item.source === edge.source && item.target === edge.target && !item.sourcePort)) {
      setMessage('Bind or remove the other unfinished connection between these nodes first.'); return;
    }
    setEdges(current => current.map(edge => edge.id === id
      ? { ...edge, sourcePort: binding?.sourcePort, targetPort: binding?.targetPort } : edge));
    setDirty(true);
  }
  function inspect(id: string) {
    const n = nodes.find(item => item.id === id);
    if (!n) return;
    setSelected(id); setEdgeId(null); setInspectorOpen(true); setMenu(null);
  }
  function remove(id: string) {
    setNodes(current => current.filter(n => n.id !== id));
    setEdges(current => current.filter(e => e.source !== id && e.target !== id));
    setSelected(null); setEdgeId(null); setDirty(true); setMenu(null);
  }
  function duplicate(id: string) {
    const original = nodes.find(n => n.id === id);
    if (!original) return;
    const next = crypto.randomUUID();
    setNodes(current => [...current, { ...original, id: next, selected: false,
      position: { x: original.position.x + 55, y: original.position.y + 80 },
      data: { ...original.data, config: structuredClone(original.data.config) } }]);
    setSelected(next); setDirty(true); setMenu(null);
  }
  function addNode(moduleVersionId: string, config: Record<string, unknown> = {}) {
    if (loading || saving) return;
    const rect = canvas.current?.getBoundingClientRect();
    const point = insertion.current ?? (rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : { x: 100, y: 100 });
    const origin = flow.current?.screenToFlowPosition(point) ?? { x: 80, y: 80 };
    const position = findOpenPosition(origin, nodes);
    const id = crypto.randomUUID();
    setNodes(current => [...current, { id, type: 'module', position, data: { label: '', moduleVersionId, config, category: 'Other' } }]);
    insertion.current = null; setSelected(id); setEdgeId(null); setDirty(true);
    setMenu(null); setLibraryOpen(false); setInspectorOpen(true); setMessage('');
  }
  function addRole(role: NodeRole) {
    addNode(roleVersionId(role), { arclineNode: { role } });
  }
  function updateNode(id: string, update: (data: ModuleData) => ModuleData) {
    setNodes(current => current.map(n => n.id === id ? { ...n, data: update(n.data) } : n));
    setDirty(true);
  }
  function selectImplementation(versionId: string | null) {
    if (!selectedNode || !selectedRole) return;
    const next = versionId ?? roleVersionId(selectedRole);
    if (next === selectedNode.data.moduleVersionId) return;
    updateNode(selectedNode.id, data => ({ ...data, moduleVersionId: next }));
    setMessage('Implementation changed. Save Blueprint to recheck its port bindings.');
  }
  function connect(connection: Connection) {
    if (!connection.source || !connection.target || connection.source === connection.target) {
      setMessage('Choose two different modules.'); return;
    }
    const { source, target } = connection;
    const proposed = suggestPortBinding(describeNode(source).module?.manifest?.provides ?? [], availablePorts(target));
    if (!proposed && edges.some(edge => edge.source === source && edge.target === target && !edge.sourcePort)) {
      setMessage('Choose ports for the existing connection first.'); return;
    }
    const id = crypto.randomUUID();
    setEdges(current => [...current, { id, source, target, ...proposed }]);
    setDirty(true); setMessage(''); inspectEdge(id);
  }
  function applyConfig(text: string) {
    try {
      const config: unknown = JSON.parse(text);
      if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('Configuration must be a JSON object.');
      if (selected) {
        const settings = { ...config as Record<string, unknown> };
        delete settings.arclineNode;
        updateNode(selected, data => ({ ...data, config: {
          ...settings, ...(data.config.arclineNode ? { arclineNode: data.config.arclineNode } : {}),
        } }));
      }
      setMessage('Configuration applied.');
    } catch (e) { setMessage((e as Error).message); }
  }
  async function save() {
    const doc: Blueprint = { name: name.trim(), revision, nodes: nodes.map(n => ({ id: n.id, position: n.position,
      moduleVersionId: n.data.moduleVersionId, config: n.data.config })),
      edges: edges.map(({ id, source, target, sourcePort, targetPort }) => ({
        id, source, target, ...(sourcePort && targetPort ? { sourcePort, targetPort } : {}),
      })) };
    const errors = validateBlueprint(doc.nodes, doc.edges);
    if (errors.length) { setMessage(errors.join(' ')); return; }
    setSaving(true); setMessage('');
    try {
      const saved = await request<Blueprint>('/projects/' + projectId + '/blueprint', { method: 'PUT', token, body: doc });
      onSaved(saved); setName(saved.name ?? doc.name!);
      setRevision(saved.revision); setDirty(false); setConflict(false); setMessage('Blueprint saved.');
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) { setConflict(true); setMessage('Blueprint changed elsewhere. Reload to discard local changes.'); }
      else setMessage((e as Error).message);
    } finally { setSaving(false); }
  }
  const displayNodes: FlowNode[] = nodes.map(n => {
    const entry = catalog.find(m => m.versionId === n.data.moduleVersionId);
    const role = nodeRole(n.data);
    return { ...n, type: 'module', selected: n.id === selected, data: { ...n.data,
      label: labels.get(n.id) ?? 'Unavailable module',
      category: role ? nodeRoles[role].category : entry ? moduleCategory(entry) : n.data.category,
      implementation: role && (entry ? entry.name + ' · v' + entry.version : 'Choose implementation'),
      inspect: () => inspect(n.id), duplicate: () => duplicate(n.id), remove: () => remove(n.id) } };
  });
  function openLibrary(e?: React.MouseEvent) {
    if (e) insertion.current = { x: e.clientX, y: e.clientY };
    setLibraryOpen(true); setMenu(null);
    setTimeout(() => searchInput.current?.focus(), 0);
  }
  const content = <section ref={editor} className={styles.editor + (fallbackFullscreen ? ' ' + styles.maximized : '')} aria-label="Blueprint editor">
    {message && <div className={styles.message} role="status">{message}<button className="secondary" onClick={() => setMessage('')} aria-label="Dismiss message">×</button></div>}
    <div className={styles.body} inert={saving}>
      <aside className={styles.library + (libraryOpen ? ' ' + styles.open : '')}>
        <div className={styles.panelHeading}><strong>Add a node</strong><button className={styles.close} onClick={() => setLibraryOpen(false)} aria-label="Close library">×</button></div>
        <div className={styles.libraryFilters}>
          <label className={styles.search}><WorkspaceIcon name="search" /><input ref={searchInput} aria-label="Search modules" placeholder="Search modules" value={query}
            onChange={e => { setQuery(e.target.value); setPage(0); }} /></label>
          <select aria-label="Module category" value={category} onChange={e => { setCategory(e.target.value); setPage(0); }}>
            <option value="">All categories</option>{categories.map(c => <option key={c}>{c}</option>)}
          </select>
          <select aria-label="Module kind" value={kind} onChange={e => { setKind(e.target.value); setPage(0); }}>
            <option value="">All kinds</option><option value="function">Functions</option>
            <option value="micro-module">Micro-modules</option><option value="module">Modules</option>
            <option value="composite">Composites</option>
          </select>
          <select aria-label="Module source" value={origin} onChange={e => { setOrigin(e.target.value as ModuleOrigin | ''); setPage(0); }}>
            <option value="">All sources</option>
            <option value="upload">ModuleHub uploads</option>
            <option value="example">Design examples</option>
            {catalog.some(item => moduleOrigin(item) === 'legacy') && <option value="legacy">Legacy listings</option>}
            {catalog.some(item => moduleOrigin(item) === 'fixture') && <option value="fixture">Development fixtures</option>}
          </select>
            <label style={{ fontSize: 12, display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 6 }}><input type="checkbox" style={{ width: 'auto' }} checked={olderVersions}
              onChange={e => { setOlderVersions(e.target.checked); setPage(0); }} /> Show older versions</label>
        </div>
        <div className={styles.libraryList}>
          {filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE).map(item => <button className={styles.libraryItem} key={item.versionId}
            draggable onDragStart={e => { e.dataTransfer.setData('application/arcline-module', item.versionId); e.dataTransfer.effectAllowed = 'copy'; }}
            onClick={() => addNode(item.versionId)} disabled={loading || saving}>
            <span className={styles.itemIcon}><WorkspaceIcon name={moduleCategory(item) === 'Database' ? 'database' : 'box'} /></span>
            <span><strong>{item.name}</strong><small>{item.manifest?.kind ?? 'module'} · v{item.version}</small></span>
            <WorkspaceIcon name="plus" size={15} />
          </button>)}
          {!filtered.length && <p className={styles.empty}>{catalogError || 'No matching modules. Create a reusable module from the Blueprint toolbar.'}</p>}
        </div>
        <div className={styles.pagination}><button className="secondary" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>‹</button>
          <span>{currentPage + 1} / {pages}</span><button className="secondary" disabled={currentPage >= pages - 1} onClick={() => setPage(currentPage + 1)}>›</button></div>
      </aside>
      <div className={styles.canvas} ref={canvas} onDragOver={e => {
        if (e.dataTransfer.types.includes('application/arcline-module') || e.dataTransfer.types.includes('application/arcline-role')) {
          e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
        }
      }} onDrop={e => {
        const id = e.dataTransfer.getData('application/arcline-module');
        const item = catalog.find(m => m.versionId === id);
        const role = e.dataTransfer.getData('application/arcline-role');
        if (item || Object.hasOwn(nodeRoles, role)) {
          e.preventDefault(); e.stopPropagation(); insertion.current = { x: e.clientX, y: e.clientY };
          if (item) addNode(item.versionId); else addRole(role as NodeRole);
        }
      }}>
        <div className={styles.canvasBar}>
          <div className={styles.toolGroup}>
            <button className={'secondary ' + styles.toggle} onClick={() => openLibrary()}><WorkspaceIcon name="plus" /> Modules</button>
            <input aria-label="Canvas blueprint name" maxLength={100} disabled={loading || saving} value={name}
              onChange={e => { setName(e.target.value); setDirty(true); }} />
            <span className={styles.status}><i /> {dirty ? 'Unsaved' : 'Saved'} · r{revision}</span>
            <button className="secondary" disabled={saving} onClick={() => { if (!dirty || confirm('Discard unsaved blueprint changes?')) void load(); }}>Reload</button>
            <button onClick={() => void save()} disabled={!dirty || !name.trim() || loading || saving || conflict}><WorkspaceIcon name="save" size={15} /> {saving ? 'Saving…' : 'Save'}</button>
            <button className="secondary" disabled={dirty || !revision || saving || loading}
                title="Check saved connection compatibility" onClick={() => setCheckAttempt(attempt => attempt + 1)}>Check connections</button>
            <button className="secondary" disabled={dirty || !revision || saving || loading}
              onClick={() => setCheckAttempt(attempt => attempt + 1)}>Validate Blueprint</button>
            <details><summary>Build application</summary>
              <LocalBuild projectId={projectId} token={token} blueprint disabled={dirty || !revision || saving || loading || conflict}
                adapterCandidates={edges.filter(edge => edgeResults.get(edge.id)?.status === 'needs-adapter')
                  .map(edge => ({ id: edge.id, label: describeNode(edge.source).name + ' → ' + describeNode(edge.target).name }))} />
            </details>
            <details><summary>Publish composite</summary>
              <CompositePublisher token={token} catalog={catalog} onPublished={onModuleUploaded}
                nodes={nodes.map(n => ({ id: n.id, position: n.position, moduleVersionId: n.data.moduleVersionId, config: n.data.config }))}
                edges={edges} />
            </details>
            <details><summary>Create reusable module</summary>
              <ModuleAuthor token={token} onPublished={onModuleUploaded} />
            </details>
          </div>
          <div className={styles.toolGroup}>
            <button className={'secondary ' + styles.toggle} onClick={() => setInspectorOpen(!inspectorOpen)}><WorkspaceIcon name="settings" /> Inspector</button>
            <button className="secondary" aria-label={fullscreen || fallbackFullscreen ? 'Exit fullscreen canvas' : 'Fullscreen canvas'}
              title={fullscreen || fallbackFullscreen ? 'Exit fullscreen' : 'Maximize canvas'} aria-pressed={fullscreen || fallbackFullscreen}
              onClick={() => void toggleFullscreen()}><WorkspaceIcon name={fullscreen || fallbackFullscreen ? 'minimize' : 'maximize'} size={17} /></button>
          </div>
        </div>
        {loading ? <p className={styles.empty}>Loading blueprint…</p> : <ReactFlow<FlowNode, Edge> nodes={displayNodes} edges={edges.map(edge => {
          const status = edgeResults.get(edge.id)?.status;
          const colour = status ? statusColors[status] : '#b1a2ff';
          return { ...edge, ...(status ? { label: compatibilityLabels[status] } : {}), style: { stroke: colour, strokeWidth: 2 },
            markerEnd: { type: MarkerType.ArrowClosed, color: colour } };
        })} nodeTypes={nodeTypes}
          onInit={instance => { flow.current = instance; }} onNodesChange={(changes: NodeChange<FlowNode>[]) => {
            setNodes(current => applyNodeChanges(changes, current));
            if (changes.some(c => c.type === 'position' && !c.dragging)) setDirty(true);
          }} onEdgesChange={(changes: EdgeChange[]) => {
            setEdges(current => applyEdgeChanges(changes, current));
          }} onConnect={connect} onNodeClick={(_, n) => inspect(n.id)}
          onEdgeClick={(_, e) => inspectEdge(e.id)}
          onPaneClick={() => { setSelected(null); setEdgeId(null); setMenu(null); }}
          onNodeContextMenu={(e, n) => { e.preventDefault(); setSelected(n.id); setMenu({ x: e.clientX, y: e.clientY, node: n.id }); }}
          onPaneContextMenu={e => { e.preventDefault(); insertion.current = { x: e.clientX, y: e.clientY }; setMenu({ x: e.clientX, y: e.clientY }); }}
          deleteKeyCode={null} fitView fitViewOptions={{ maxZoom: 1, padding: 0.3 }} minZoom={0.15} maxZoom={2} panOnScroll zoomOnScroll={false}
          defaultEdgeOptions={{ type: 'smoothstep', markerEnd: { type: MarkerType.ArrowClosed, color: '#b1a2ff' }, style: { stroke: '#b1a2ff', strokeWidth: 2 } }}>
          <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} color="#414a60" />
          <Controls showInteractive={false} />
          <MiniMap pannable zoomable nodeColor={n => n.selected ? '#a99aff' : '#59668b'} maskColor="#131824aa" />
        </ReactFlow>}
        {!loading && !nodes.length && <div className={styles.canvasEmpty}>
          <strong>Start your Blueprint</strong><span>Add a published module from the library, then connect its ports.</span>
          <button onClick={() => openLibrary()}>Browse node types</button>
        </div>}
        {!loading && nodes.length > 0 && <p className={styles.direction}>Provides → Requires</p>}
        {menu && <div className={styles.context} style={{ left: Math.min(menu.x, window.innerWidth - 180), top: Math.min(menu.y, window.innerHeight - 145) }}
          onClick={e => e.stopPropagation()}>
          {menu.node ? <>
            <button onClick={() => inspect(menu.node!)}>Open settings</button>
            <button onClick={() => duplicate(menu.node!)}>Duplicate</button>
            <button onClick={() => remove(menu.node!)}>Remove node</button>
          </> : <button onClick={() => openLibrary()}>Add module here</button>}
        </div>}
      </div>
      <aside className={styles.inspector + (inspectorOpen ? ' ' + styles.open : '')}>
        <div className={styles.panelHeading}><strong>Inspector</strong><button className={styles.close} onClick={() => setInspectorOpen(false)} aria-label="Close inspector">×</button></div>
        {edges.length > 0 && <details className={styles.connectionList}>
          <summary>Connections ({edges.length})</summary>
          {edges.map(edge => <button key={edge.id} type="button" className="secondary" onClick={() => inspectEdge(edge.id)}>
            {labels.get(edge.source)} → {labels.get(edge.target)}
            {edge.sourcePort ? <small>{edge.sourcePort} → {edge.targetPort}</small> : <small>Choose ports</small>}
          </button>)}
        </details>}
        {compatibilityError && !dirty && <p className={styles.connectionNotice} role="alert">{compatibilityError}</p>}
        {!!compatibility?.missing.length && !dirty && <details className={styles.connectionList}>
          <summary>Unconnected required ports ({compatibility.missing.length})</summary>
          {compatibility.missing.map(item => <button type="button" className="secondary"
            key={JSON.stringify([item.nodeId, item.portId])} onClick={() => inspect(item.nodeId)}>
            {labels.get(item.nodeId)} · {item.portId}
          </button>)}
        </details>}
        {selectedNode ? <div className={styles.inspectorContent} key={selectedNode.id}>
          <h2>{labels.get(selectedNode.id)}</h2>
          <label>Node name<input maxLength={80} placeholder={selectedRole ? nodeRoles[selectedRole].label : selectedModule?.name ?? 'Module'}
            value={nodeSettings(selectedNode.data.config).name ?? ''}
            onChange={e => {
              const name = e.target.value;
              updateNode(selectedNode.id, data => ({ ...data, config: {
                ...data.config, arclineNode: { ...nodeSettings(data.config), name },
              } }));
            }} /></label>
          {selectedRole === 'dashboard' ? <DashboardNodeSettings token={token} catalog={catalog}
            selectedVersionId={selectedNode.data.moduleVersionId === roleVersionId(selectedRole) ? null : selectedNode.data.moduleVersionId}
            onSelectVersion={selectImplementation} onModuleUploaded={onModuleUploaded} /> : selectedRole && <>
            <label>Implementation<select value={selectedModule?.versionId ?? ''} onChange={e => selectImplementation(e.target.value || null)}>
              <option value="">Choose a ModuleHub version</option>
              {implementations.map(item => <option key={item.versionId} value={item.versionId}>{item.name} · v{item.version}{item.ownerId === viewerId ? ' · You' : ''}</option>)}
            </select></label>
            {implementations.length === 0 && <p>{catalogError || 'Upload an implementation in ModuleHub to use this type in a build. You can arrange and connect it while you design.'}</p>}
            {selectedRole === 'postgresql' || selectedRole === 'postgresql-connector' ? <PostgresNodeSettings
              projectId={projectId} token={token} config={selectedNode.data.config}
              onChange={config => updateNode(selectedNode.id, data => ({ ...data, config }))}
              onOpenDataDesigner={async () => {
                if (fullscreen || fallbackFullscreen) await toggleFullscreen();
                onOpenDataDesigner();
              }} connector={selectedRole === 'postgresql-connector'}
              dataModelRefreshKey={dataModelRefreshKey} /> : null}
          </>}
          {selectedModule ? <details><summary>Module version and ports</summary>
            {selectedModule.description && <p>{selectedModule.description}</p>}
            <ModuleDetails module={selectedModule} viewerId={viewerId} />
          </details> : (!selectedRole || selectedNode.data.moduleVersionId !== roleVersionId(selectedRole)) &&
            <p>The saved ModuleHub version is unavailable. {selectedRole && 'Choose a visible implementation.'}</p>}
          {!selectedRole && postgresProvider && <PostgresNodeSettings
            projectId={projectId} token={token} config={selectedNode.data.config}
            onChange={config => updateNode(selectedNode.id, data => ({ ...data, config }))}
            onOpenDataDesigner={async () => {
              if (fullscreen || fallbackFullscreen) await toggleFullscreen();
              onOpenDataDesigner();
            }} connector={postgresConnector} dataModelRefreshKey={dataModelRefreshKey} />}
          {!postgresProvider && selectedRole !== 'postgresql' && selectedRole !== 'postgresql-connector' && selectedRole !== 'dashboard' &&
            <details><summary>Module settings</summary><ModuleConfiguration key={selectedNode.id}
              initial={Object.fromEntries(Object.entries(selectedNode.data.config).filter(([key]) => key !== 'arclineNode'))} onApply={applyConfig} /></details>}
          <div className={styles.inspectorActions}><button className="secondary" onClick={() => duplicate(selectedNode.id)}>Duplicate</button>
            <button className="secondary" onClick={() => remove(selectedNode.id)}>Remove</button></div>
        </div> : selectedEdge ? <div className={styles.inspectorContent}><h2>Connection</h2>
          <p><strong>{provider.name} → {consumer.name}</strong></p>
          <p role="status" aria-label="Connection compatibility">
            {dirty ? 'Save Blueprint to check this connection.' : selectedResult
              ? <><strong>{compatibilityLabels[selectedResult.status]}.</strong> {selectedResult.reason}</>
              : compatibilityError ? 'Compatibility check unavailable.' : 'Checking the saved connection…'}
          </p>
          <label>Port binding<select value={chosenBinding} onChange={event => {
            const binding = bindings.find(item => item.key === event.target.value);
            updateBinding(selectedEdge.id, binding && { sourcePort: binding.offer.id, targetPort: binding.need.id });
          }}>
            <option value="">Choose provided and required ports</option>
            {chosenBinding && !bindings.some(binding => binding.key === chosenBinding) &&
              <option value={chosenBinding} disabled>{selectedEdge.sourcePort} → {selectedEdge.targetPort} (unavailable)</option>}
            {bindings.map(binding => <option key={binding.key} value={binding.key}>{binding.offer.id} → {binding.need.id}</option>)}
          </select></label>
          {proposal && <button type="button" className="secondary" onClick={() => updateBinding(selectedEdge.id, proposal)}>
            Use suggested binding ({proposal.sourcePort} → {proposal.targetPort})
          </button>}
          <p>The arrow shows who provides a capability and who requires it. A runtime request may travel back toward the provider.</p>
          {provider.module?.manifest && <PortList label={provider.name + ' provides'} ports={provider.module.manifest.provides} />}
          {consumer.module?.manifest && <PortList label={consumer.name + ' requires'} ports={consumer.module.manifest.requires} />}
          <p>Save Blueprint to keep the port binding. Build the saved application from the Blueprint toolbar.</p>
          <button className="secondary" onClick={() => { setEdges(current => current.filter(e => e.id !== edgeId)); setEdgeId(null); setDirty(true); }}>Remove connection</button>
        </div> : <div className={styles.inspectorContent}><p>Select a module or connection to inspect it.</p>
          <p>Drag from the provider’s right handle to the consumer’s left handle. Right-click the canvas for actions.</p></div>}
      </aside>
    </div>
  </section>;
  return fallbackFullscreen ? createPortal(content, document.body) : content;
}
