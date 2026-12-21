'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ReactFlow, Background, BackgroundVariant, Controls, MiniMap, Handle, Position, NodeToolbar,
  applyNodeChanges, applyEdgeChanges, addEdge, type Node, type Edge, type Connection, type NodeChange,
  type EdgeChange, type ReactFlowInstance, type NodeProps } from '@xyflow/react';
import { request, ApiError, type Blueprint } from '../lib/api';
import { findOpenPosition, validateBlueprint } from '../lib/blueprint';
import { categories, fetchCatalog, filterCatalog, latestCatalog, moduleCategory, type CatalogModule } from '../lib/catalog';
import { WorkspaceIcon } from './WorkspaceIcon';
import { ModuleConfiguration } from './ModuleConfiguration';
import styles from './BlueprintEditor.module.css';

type ModuleData = { label: string; moduleVersionId: string; config: Record<string, unknown>;
  category: string; inspect?: () => void; duplicate?: () => void; remove?: () => void };
type FlowNode = Node<ModuleData>;

function ModuleNode({ data, selected }: NodeProps<FlowNode>) {
  return <>
    <NodeToolbar isVisible={selected} className={styles.nodeTools}>
      <button className="nodrag" onClick={data.inspect}>Settings</button>
      <button className="nodrag" onClick={data.duplicate}>Duplicate</button>
      <button className="nodrag" onClick={data.remove}>Remove</button>
    </NodeToolbar>
    <div className={styles.node + ' ' + (selected ? styles.selectedNode : '')} data-category={data.category}>
      <Handle type="target" position={Position.Left} />
      <span className={styles.nodeIcon}><WorkspaceIcon name={data.category === 'Database' ? 'database' : 'box'} /></span>
      <div><small>{data.category}</small><strong>{data.label}</strong></div>
      <Handle type="source" position={Position.Right} />
    </div>
  </>;
}
const nodeTypes = { module: ModuleNode };
const PAGE_SIZE = 6;

export function BlueprintEditor({ projectId, token, compact = false, onDirtyChange, onSaved, onValidate }: { onSaved: (doc: Blueprint) => void; onValidate: () => void; projectId: string; token: string; compact?: boolean; onDirtyChange?: (dirty: boolean) => void }) {
  const [name, setName] = useState('Main blueprint');
  const [nodes, setNodes] = useState<FlowNode[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [catalog, setCatalog] = useState<CatalogModule[]>([]);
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
  const [olderVersions, setOlderVersions] = useState(false);
  const [page, setPage] = useState(0);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; node?: string } | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [fallbackFullscreen, setFallbackFullscreen] = useState(false);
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
    if (compact) { setInspectorOpen(false); setLibraryOpen(false); }
  }, [compact]);
  useEffect(() => {
    let active = true;
    fetchCatalog(token).then(items => { if (active) setCatalog(items); })
      .catch(() => { if (active) setMessage('Module catalog unavailable. Existing nodes remain editable.'); });
    return () => { active = false; };
  }, [token]);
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

  const filtered = useMemo(() => filterCatalog(olderVersions ? catalog : latestCatalog(catalog), query, category), [catalog, query, category, olderVersions]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages - 1);
  const selectedNode = nodes.find(n => n.id === selected);
  const selectedModule = catalog.find(m => m.versionId === selectedNode?.data.moduleVersionId);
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
  function addModule(item: CatalogModule) {
    const rect = canvas.current?.getBoundingClientRect();
    const point = insertion.current ?? (rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : { x: 100, y: 100 });
    const origin = flow.current?.screenToFlowPosition(point) ?? { x: 80, y: 80 };
    const position = findOpenPosition(origin, nodes);
    const id = crypto.randomUUID();
    setNodes(current => [...current, { id, type: 'module', position,
      data: { label: item.name, moduleVersionId: item.versionId, config: {}, category: moduleCategory(item) } }]);
    insertion.current = null; setSelected(id); setEdgeId(null); setDirty(true);
    setMenu(null); setLibraryOpen(false); setInspectorOpen(true); setMessage('');
  }
  function connect(connection: Connection) {
    if (!connection.source || !connection.target || connection.source === connection.target ||
      edges.some(e => e.source === connection.source && e.target === connection.target)) {
      setMessage('Choose two different modules without an existing connection.'); return;
    }
    setEdges(current => addEdge({ ...connection, id: crypto.randomUUID() }, current)); setDirty(true); setMessage('');
  }
  function applyConfig(text: string) {
    try {
      const config: unknown = JSON.parse(text);
      if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('Configuration must be a JSON object.');
      setNodes(current => current.map(n => n.id === selected ? { ...n, data: { ...n.data, config: config as Record<string, unknown> } } : n));
      setDirty(true); setMessage('Configuration applied.');
    } catch (e) { setMessage((e as Error).message); }
  }
  async function save() {
    const doc: Blueprint = { name: name.trim(), revision, nodes: nodes.map(n => ({ id: n.id, position: n.position,
      moduleVersionId: n.data.moduleVersionId, config: n.data.config })),
      edges: edges.map(e => ({ id: e.id, source: e.source, target: e.target })) };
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
    return { ...n, type: 'module', selected: n.id === selected, data: { ...n.data,
      label: entry?.name ?? n.data.label, category: entry ? moduleCategory(entry) : n.data.category,
      inspect: () => inspect(n.id), duplicate: () => duplicate(n.id), remove: () => remove(n.id) } };
  });
  function openLibrary(e?: React.MouseEvent) {
    if (e) insertion.current = { x: e.clientX, y: e.clientY };
    setLibraryOpen(true); setMenu(null); setTimeout(() => searchInput.current?.focus(), 0);
  }
  const content = <section ref={editor} className={styles.editor + (fallbackFullscreen ? ' ' + styles.maximized : '')} aria-label="Blueprint editor">
    {message && <div className={styles.message} role="status">{message}<button className="secondary" onClick={() => setMessage('')} aria-label="Dismiss message">×</button></div>}
    <div className={styles.body}>
      <aside className={styles.library + (libraryOpen ? ' ' + styles.open : '')}>
        <div className={styles.panelHeading}><strong>Module library</strong><button className={styles.close} onClick={() => setLibraryOpen(false)} aria-label="Close library">×</button></div>
        <div className={styles.libraryFilters}>
          <label className={styles.search}><WorkspaceIcon name="search" /><input ref={searchInput} aria-label="Search modules" placeholder="Search modules" value={query}
            onChange={e => { setQuery(e.target.value); setPage(0); }} /></label>
          <select aria-label="Module category" value={category} onChange={e => { setCategory(e.target.value); setPage(0); }}>
            <option value="">All categories</option>{categories.map(c => <option key={c}>{c}</option>)}
          </select>
            <label style={{ fontSize: 12, display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 6 }}><input type="checkbox" style={{ width: 'auto' }} checked={olderVersions}
              onChange={e => { setOlderVersions(e.target.checked); setPage(0); }} /> Show older versions</label>
        </div>
        <div className={styles.libraryList}>
          {filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE).map(item => <button className={styles.libraryItem} key={item.versionId}
            draggable onDragStart={e => { e.dataTransfer.setData('application/arcline-module', item.versionId); e.dataTransfer.effectAllowed = 'copy'; }}
            onClick={() => addModule(item)}>
            <span className={styles.itemIcon}><WorkspaceIcon name={moduleCategory(item) === 'Database' ? 'database' : 'box'} /></span>
            <span><strong>{item.name}</strong><small>{moduleCategory(item)} · v{item.version}</small></span>
            <WorkspaceIcon name="plus" size={15} />
          </button>)}
          {!filtered.length && <p className={styles.empty}>No matching modules.</p>}
        </div>
        <div className={styles.pagination}><button className="secondary" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>‹</button>
          <span>{currentPage + 1} / {pages}</span><button className="secondary" disabled={currentPage >= pages - 1} onClick={() => setPage(currentPage + 1)}>›</button></div>
      </aside>
      <div className={styles.canvas} ref={canvas} onDragOver={e => {
        if (e.dataTransfer.types.includes('application/arcline-module')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }
      }} onDrop={e => {
        const id = e.dataTransfer.getData('application/arcline-module');
        const item = catalog.find(m => m.versionId === id);
        if (item) { e.preventDefault(); e.stopPropagation(); insertion.current = { x: e.clientX, y: e.clientY }; addModule(item); }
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
              title="Save your blueprint before validating" onClick={async () => {
                if (fullscreen || fallbackFullscreen) await toggleFullscreen();
                onValidate();
              }}>Validate</button>
          </div>
          <div className={styles.toolGroup}>
            <button className={'secondary ' + styles.toggle} onClick={() => setInspectorOpen(!inspectorOpen)}><WorkspaceIcon name="settings" /> Inspector</button>
            <button className="secondary" aria-label={fullscreen || fallbackFullscreen ? 'Exit fullscreen canvas' : 'Fullscreen canvas'}
              title={fullscreen || fallbackFullscreen ? 'Exit fullscreen' : 'Maximize canvas'} aria-pressed={fullscreen || fallbackFullscreen}
              onClick={() => void toggleFullscreen()}><WorkspaceIcon name={fullscreen || fallbackFullscreen ? 'minimize' : 'maximize'} size={17} /></button>
          </div>
        </div>
        {loading ? <p className={styles.empty}>Loading blueprint…</p> : <ReactFlow<FlowNode, Edge> nodes={displayNodes} edges={edges} nodeTypes={nodeTypes}
          onInit={instance => { flow.current = instance; }} onNodesChange={(changes: NodeChange<FlowNode>[]) => {
            setNodes(current => applyNodeChanges(changes, current));
            if (changes.some(c => c.type === 'position' && !c.dragging)) setDirty(true);
          }} onEdgesChange={(changes: EdgeChange[]) => {
            setEdges(current => applyEdgeChanges(changes, current));
          }} onConnect={connect} onNodeClick={(_, n) => inspect(n.id)}
          onEdgeClick={(_, e) => { setEdgeId(e.id); setSelected(null); setInspectorOpen(true); }}
          onPaneClick={() => { setSelected(null); setEdgeId(null); setMenu(null); }}
          onNodeContextMenu={(e, n) => { e.preventDefault(); setSelected(n.id); setMenu({ x: e.clientX, y: e.clientY, node: n.id }); }}
          onPaneContextMenu={e => { e.preventDefault(); insertion.current = { x: e.clientX, y: e.clientY }; setMenu({ x: e.clientX, y: e.clientY }); }}
          deleteKeyCode={null} fitView fitViewOptions={{ maxZoom: 1, padding: 0.3 }} minZoom={0.15} maxZoom={2} panOnScroll zoomOnScroll={false}
          defaultEdgeOptions={{ type: 'smoothstep', style: { stroke: '#8b83d4', strokeWidth: 2 } }}>
          <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} color="#414a60" />
          <Controls showInteractive={false} />
          <MiniMap pannable zoomable nodeColor={n => n.selected ? '#a99aff' : '#59668b'} maskColor="#131824aa" />
        </ReactFlow>}
        {!loading && !nodes.length && <div className={styles.canvasEmpty}>
          <strong>Start your blueprint</strong><span>Add a module to begin composing your application.</span>
          <button onClick={() => openLibrary()}>Browse modules</button>
        </div>}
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
        {selectedNode ? <div className={styles.inspectorContent}>
          <span className={styles.kicker}>MODULE SETTINGS</span>
          <h2>{selectedModule?.name ?? selectedNode.data.label}</h2>
          <p>{selectedModule?.description ?? 'Configure this module instance.'}</p>
          <ModuleConfiguration key={selectedNode.id} initial={selectedNode.data.config} onApply={applyConfig} />
          <div className={styles.inspectorActions}><button className="secondary" onClick={() => duplicate(selectedNode.id)}>Duplicate</button>
            <button className="secondary" onClick={() => remove(selectedNode.id)}>Remove</button></div>
        </div> : edgeId ? <div className={styles.inspectorContent}><h2>Connection</h2>
          <button className="secondary" onClick={() => { setEdges(current => current.filter(e => e.id !== edgeId)); setEdgeId(null); setDirty(true); }}>Remove connection</button>
        </div> : <div className={styles.inspectorContent}><p>Select a module or connection to inspect it.</p>
          <p>Drag between module handles to connect them. Right-click the canvas for actions.</p></div>}
      </aside>
    </div>
  </section>;
  return fallbackFullscreen ? createPortal(content, document.body) : content;
}
