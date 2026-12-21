'use client';

import { useRef, useState } from 'react';
import type { Blueprint, Project } from '../lib/api';
import { BlueprintEditor } from './BlueprintEditor';
import { DataDesigner } from './DataDesigner';
import { CompositionLab } from './CompositionLab';
import { WorkspaceIcon } from './WorkspaceIcon';
import styles from './ProjectWorkspace.module.css';

type View = 'blueprint' | 'data' | 'lab';
export function ProjectWorkspace({ project, token, onBack }: { project: Project; token: string; onBack: () => void }) {
  const [canvas, setCanvas] = useState<Blueprint>();
  const [focusCanvas, setFocusCanvas] = useState(0);
  const [view, setView] = useState<View>('blueprint');
  const [split, setSplit] = useState(false);
  const [ratio, setRatio] = useState(57);
  const [dragOver, setDragOver] = useState(false);
  const [blueprintDirty, setBlueprintDirty] = useState(false);
  const [dataDirty, setDataDirty] = useState(false);
  const [labDirty, setLabDirty] = useState(false);
  const area = useRef<HTMLDivElement>(null);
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
        {(['blueprint', 'data', 'lab'] as const).map(tab => <button key={tab} role="tab"
          aria-selected={split ? tab !== 'lab' : view === tab} className={(split ? tab !== 'lab' : view === tab) ? styles.active : ''}
          draggable={tab !== 'lab'} onDragStart={e => { e.dataTransfer.setData('text/plain', tab); e.dataTransfer.effectAllowed = 'move'; }}
          onClick={() => select(tab)}>
          <WorkspaceIcon name={tab === 'blueprint' ? 'layers' : tab === 'lab' ? 'grid' : 'database'} /> {tab === 'blueprint' ? 'Blueprint' : tab === 'lab' ? 'Composition Lab' : 'Data designer'}
        </button>)}
      </div>
      <div className={styles.actions}>
        <button className={styles.outline} disabled={view === 'lab' && !split} onClick={() => setSplit(!split)} aria-pressed={split}>
          <WorkspaceIcon name="split" /> {split ? 'Single view' : 'Split view'}
        </button>
      </div>
    </div>
    <div className={styles.area} hidden={view !== 'lab' || split}><CompositionLab canvas={canvas} focusCanvas={focusCanvas} canvasDirty={blueprintDirty} projectId={project.id} token={token} onDirtyChange={setLabDirty} /></div>
    <div hidden={view === 'lab' && !split} ref={area} className={styles.area} onDragOver={e => {
      if (e.dataTransfer.types.includes('text/plain')) { e.preventDefault(); setDragOver(true); }
    }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as globalThis.Node)) setDragOver(false); }}
      onDrop={e => {
        e.preventDefault(); setDragOver(false);
        const tab = e.dataTransfer.getData('text/plain');
        if (tab === 'blueprint' || tab === 'data') { setView('blueprint'); setSplit(true); }
      }}>
      <div className={styles.panes} style={split ? { gridTemplateColumns: `minmax(0, ${ratio}fr) 8px minmax(0, ${100 - ratio}fr)` } : undefined}>
        <div className={styles.pane} hidden={!split && view !== 'blueprint'}>
          <BlueprintEditor onSaved={setCanvas} onValidate={() => { setFocusCanvas(n => n + 1); select('lab'); }} projectId={project.id} token={token} compact={split} onDirtyChange={setBlueprintDirty} />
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
          <DataDesigner projectId={project.id} token={token} onDirtyChange={setDataDirty} />
        </div>
      </div>
      {dragOver && <div className={styles.drop}>Drop to open split view</div>}
    </div>
  </div>;
}
