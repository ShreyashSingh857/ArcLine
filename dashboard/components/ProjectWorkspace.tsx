'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Blueprint, Project } from '../lib/api';
import { fetchCatalog, moduleOrigin, type CatalogModule } from '../lib/catalog';
import { labelNodes, nodeRole } from '../lib/node-roles';
import { postgresConfig, postgresSchema } from '../lib/postgres-node-settings';
import { BlueprintEditor } from './BlueprintEditor';
import { DataDesigner } from './DataDesigner';
import { CompositionLab } from './CompositionLab';
import { BuildHistory } from './BuildHistory';
import { WorkspaceIcon } from './WorkspaceIcon';
import styles from './ProjectWorkspace.module.css';

type View = 'blueprint' | 'data' | 'lab' | 'builds';
export function ProjectWorkspace({ project, token, viewerId, onBack }: { project: Project; token: string; viewerId: string; onBack: () => void }) {
  const [canvas, setCanvas] = useState<Blueprint>();
  const [focusCanvas, setFocusCanvas] = useState(0);
  const [view, setView] = useState<View>('blueprint');
  const [split, setSplit] = useState(false);
  const [ratio, setRatio] = useState(57);
  const [dragOver, setDragOver] = useState(false);
  const [blueprintDirty, setBlueprintDirty] = useState(false);
  const [dataDirty, setDataDirty] = useState(false);
  const [labDirty, setLabDirty] = useState(false);
  const [catalog, setCatalog] = useState<CatalogModule[]>([]);
  const [catalogError, setCatalogError] = useState('');
  const [dataModelRevision, setDataModelRevision] = useState<number>();
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let open = true;
    setCatalogError('');
    fetchCatalog(token).then(items => {
      if (open) setCatalog(items);
    }).catch(() => { if (open) setCatalogError('ModuleHub could not be reached.'); });
    return () => { open = false; };
  }, [token]);
  function moduleUploaded(item: CatalogModule) {
    setCatalog(current => [item, ...current.filter(existing => existing.versionId !== item.versionId)]);
  }
  const { names, versions, buildBlockers } = useMemo(() => {
    const nodes = canvas?.nodes ?? [];
    const names = labelNodes(nodes, catalog);
    const versions = new Map<string, string>();
    const buildBlockers: string[] = [];
    const uploads = new Map(catalog.filter(item => moduleOrigin(item) === 'upload').map(item => [item.versionId, item]));
    for (const node of nodes) {
      const role = nodeRole(node);
      const name = names.get(node.id);
      if (uploads.has(node.moduleVersionId)) versions.set(node.id, node.moduleVersionId);
      else if (role) buildBlockers.push(name + ' needs an uploaded implementation. Choose one in Blueprint.');
      if (role !== 'postgresql') continue;
      const schema = postgresSchema(postgresConfig(node.config).schema);
      if (schema?.kind === 'custom-sql') buildBlockers.push(name + ' has a custom SQL draft. Choose a Data Designer schema or clear the draft before building.');
      else if (schema?.kind === 'saved-model' && dataModelRevision !== undefined && schema.revision !== dataModelRevision) {
        buildBlockers.push(name + ' refers to an earlier schema. Re-select the current saved data model in Blueprint.');
      }
    }
    return { names, versions, buildBlockers };
  }, [canvas, catalog, dataModelRevision]);
  const resize = (x: number) => {
    const rect = area.current?.getBoundingClientRect();
    if (rect) setRatio(Math.max(30, Math.min(70, (x - rect.left) / rect.width * 100)));
  };
  function select(next: View) { setView(next); setSplit(false); }
  return <div className={styles.workspace}>
    <div className={styles.top}>
      <button className={styles.back} onClick={() => {
        if ((!blueprintDirty && !dataDirty && !labDirty) || confirm('Discard unsaved workspace changes and return to projects?')) onBack();
      }}><WorkspaceIcon name="back" /> Projects</button>
      <span className={styles.divider} />
      <div className={styles.project}><strong>{project.name}</strong></div>
      <div className={styles.tabs} role="tablist" aria-label="Workspace views">
        {(['blueprint', 'data', 'lab', 'builds'] as const).map(tab => <button key={tab} role="tab"
          aria-selected={split ? tab === 'blueprint' || tab === 'data' : view === tab} className={(split ? tab === 'blueprint' || tab === 'data' : view === tab) ? styles.active : ''}
          draggable={tab === 'blueprint' || tab === 'data'} onDragStart={e => { e.dataTransfer.setData('text/plain', tab); e.dataTransfer.effectAllowed = 'move'; }}
          onClick={() => select(tab)}>
          <WorkspaceIcon name={tab === 'blueprint' ? 'layers' : tab === 'data' ? 'database' : 'grid'} /> {tab === 'blueprint' ? 'Blueprint' : tab === 'lab' ? 'Composition Lab' : tab === 'builds' ? 'Builds' : 'Data designer'}
        </button>)}
      </div>
      <div className={styles.actions}>
        <button className={styles.outline} disabled={(view === 'lab' || view === 'builds') && !split} onClick={() => setSplit(!split)} aria-pressed={split}>
          <WorkspaceIcon name="split" /> {split ? 'Single view' : 'Split view'}
        </button>
      </div>
    </div>
    <div className={styles.area} hidden={view !== 'lab' || split}><CompositionLab canvas={canvas} focusCanvas={focusCanvas}
      canvasDirty={blueprintDirty} projectId={project.id} token={token} onDirtyChange={setLabDirty}
      canvasNodeNames={names} canvasNodeVersions={versions} canvasBuildBlockers={buildBlockers}
      catalog={catalog} onOpenBlueprint={() => select('blueprint')} /></div>
    {view === 'builds' && <div className={styles.area}><BuildHistory projectId={project.id} token={token} /></div>}
    <div hidden={(view === 'lab' || view === 'builds') && !split} ref={area} className={styles.area} onDragOver={e => {
      if (e.dataTransfer.types.includes('text/plain')) { e.preventDefault(); setDragOver(true); }
    }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as globalThis.Node)) setDragOver(false); }}
      onDrop={e => {
        e.preventDefault(); setDragOver(false);
        const tab = e.dataTransfer.getData('text/plain');
        if (tab === 'blueprint' || tab === 'data') { setView('blueprint'); setSplit(true); }
      }}>
      <div className={styles.panes} style={split ? { gridTemplateColumns: `minmax(0, ${ratio}fr) 8px minmax(0, ${100 - ratio}fr)` } : undefined}>
        <div className={styles.pane} hidden={!split && view !== 'blueprint'}>
          <BlueprintEditor onSaved={setCanvas} onValidate={() => { setFocusCanvas(n => n + 1); select('lab'); }}
            projectId={project.id} token={token} viewerId={viewerId} compact={split} onDirtyChange={setBlueprintDirty}
            catalog={catalog} catalogError={catalogError} onModuleUploaded={moduleUploaded}
            onOpenDataDesigner={() => select('data')} dataModelRefreshKey={dataModelRevision ?? -1} />
        </div>
        {split && <div className={styles.resizer} role="separator" aria-label="Resize workspace panes" aria-orientation="vertical"
          aria-valuenow={Math.round(ratio)} aria-valuemin={30} aria-valuemax={70} tabIndex={0}
          onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) resize(e.clientX); }}
          onPointerUp={e => e.currentTarget.releasePointerCapture(e.pointerId)}
          onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault(); setRatio(n => Math.max(30, Math.min(70, n + (e.key === 'ArrowLeft' ? -2 : 2))));
          } }} />}
        <div className={styles.pane} hidden={!split && view !== 'data'}>
          <DataDesigner projectId={project.id} token={token} onDirtyChange={setDataDirty} onModelRevision={setDataModelRevision} />
        </div>
      </div>
      {dragOver && <div className={styles.drop}>Drop to open split view</div>}
    </div>
  </div>;
}
