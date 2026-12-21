'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiError, request } from '../lib/api';
import { LocalBuild } from './LocalBuild';
import { WorkspaceIcon } from './WorkspaceIcon';
import { DataModelDiagram } from './DataModelDiagram';
import styles from './DataDesigner.module.css';
import { accessModes, deleteRules, fieldTypes, operations, newEntity, removeEntity, removeField, validateModel,
  type AccessMode, type DataModel, type DeleteRule, type FieldType, type ModelEntity, type ModelField, type ModelRelationship } from '../lib/data-model';

type GenerationPreview = { revision: number; files: { path: string; content: string }[] };

export function DataDesigner({ projectId, token, onDirtyChange, onModelRevision }: {
  projectId: string; token: string; onDirtyChange?: (dirty: boolean) => void; onModelRevision?: (revision: number) => void;
}) {
  const [model, setModel] = useState<DataModel | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [message, setMessage] = useState('');
  const [source, setSource] = useState('');
  const [target, setTarget] = useState('');
  const [rule, setRule] = useState<DeleteRule>('restrict');
  const [preview, setPreview] = useState<GenerationPreview | null>(null);
  const [previewPath, setPreviewPath] = useState('');
  const [previewing, setPreviewing] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [tab, setTab] = useState<'overview' | 'fields' | 'access' | 'relations' | 'build'>('overview');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [nameError, setNameError] = useState('');
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => {
    if (message !== 'Data model saved.') return;
    const timer = window.setTimeout(() => setMessage(''), 3500);
    return () => window.clearTimeout(timer);
  }, [message]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const path = '/projects/' + projectId + '/data-model';
  const load = useCallback(async () => {
    try {
      const result = await request<DataModel>(path, { token });
      setModel(result); onModelRevision?.(result.revision); setDirty(false); setConflict(false); setMessage(''); setPreview(null);
    } catch (e) { setMessage((e as Error).message); }
  }, [path, token, onModelRevision]);
  useEffect(() => { void load(); }, [load]);
  function edit(next: DataModel) { setModel(next); setDirty(true); setMessage(''); setPreview(null); }
  function entityEdit(id: string, update: (e: ModelEntity) => ModelEntity) {
    if (model) edit({ ...model, entities: model.entities.map(e => e.id === id ? update(e) : e) });
  }
  function fieldEdit(entityId: string, fieldId: string, update: (f: ModelField) => ModelField) {
    entityEdit(entityId, e => ({ ...e, fields: e.fields.map(f => f.id === fieldId ? update(f) : f) }));
  }
  async function save() {
    if (!model) return;
    const errors = validateModel(model);
    if (errors.length) { setMessage(errors.join(' ')); return; }
    setSaving(true); setMessage('');
    try {
      const saved = await request<DataModel>(path, { method: 'PUT', token, body: model });
      setModel(saved); onModelRevision?.(saved.revision); setDirty(false); setConflict(false); setMessage('Data model saved.'); setPreview(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setConflict(true); setMessage('This model changed elsewhere. Reload to discard local edits.');
      } else setMessage((e as Error).message);
    } finally { setSaving(false); }
  }
  async function generatePreview() {
    if (!model || dirty || conflict) return;
    setPreviewing(true); setMessage(''); setPreview(null);
    try {
      const result = await request<GenerationPreview>('/projects/' + projectId + '/generation-preview', { method: 'POST', token });
      setPreview(result); setPreviewPath(result.files[0]?.path ?? '');
    } catch (e) { setMessage((e as Error).message); }
    finally { setPreviewing(false); }
  }
  function addRelationship() {
    if (!model || !source || !target) return;
    const find = (key: string) => model.entities.flatMap(entity => entity.fields.map(field => ({ entity, field })))
      .find(({ entity, field }) => JSON.stringify([entity.id, field.id]) === key);
    const from = find(source), to = find(target);
    if (!from || !to || source === target || from.field.type === 'enum' || from.field.type !== to.field.type || !to.field.unique ||
        (rule === 'setNull' && from.field.required) ||
        model.relationships.some(r => r.sourceEntityId === from.entity.id && r.sourceFieldId === from.field.id)) {
      setMessage('Choose different matching fields, a unique target, and a nullable source for setNull.'); return;
    }
    const relationship: ModelRelationship = { id: crypto.randomUUID(), sourceEntityId: from.entity.id,
      sourceFieldId: from.field.id, targetEntityId: to.entity.id, targetFieldId: to.field.id, onDelete: rule };
    edit({ ...model, relationships: [...model.relationships, relationship] });
    setSource(''); setTarget('');
  }
  const fields = model?.entities.flatMap(e => e.fields.map(f => ({ ...f, key: JSON.stringify([e.id, f.id]), label: e.name + '.' + f.name }))) ?? [];
  const entity = model?.entities.find(e => e.id === activeId) ?? model?.entities[0];
  const visible = model?.entities.filter(e => e.name.toLowerCase().includes(search.toLowerCase())) ?? [];
  function addEntity() {
    if (!model) return;
    const name = newName.trim();
    if (!/^[A-Za-z][A-Za-z0-9_]{0,62}$/.test(name) || model.entities.some(e =>
      e.name.toLowerCase().replace(/_/g, '') === name.toLowerCase().replace(/_/g, ''))) {
      setNameError('Use a unique name beginning with a letter. Letters, numbers and underscores are allowed.');
      return;
    }
    const id = crypto.randomUUID();
    edit({ ...model, entities: [...model.entities, newEntity(id, name)] });
    setActiveId(id); setTab('fields'); setAdding(false); setNewName(''); setNameError('');
  }
  function openAdd() { setNewName(''); setNameError(''); setAdding(true); }
  return <section className={styles.designer} aria-label="Data designer">
    <div className={styles.header}>
      <div><span className={styles.kicker}>Schema workspace</span><h1>Data designer</h1></div>
      <div className={styles.actions}>
        {model && <span className={styles.status}>r{model.revision}{dirty ? ' · unsaved' : ' · saved'}</span>}
        <button className="secondary" disabled={saving || previewing} onClick={() => {
          if (!dirty || confirm('Discard unsaved model changes?')) void load();
        }}>Reload</button>
        <button disabled={!model || !dirty || saving || conflict} onClick={() => void save()}>
          <WorkspaceIcon name="save" /> {saving ? 'Saving…' : 'Save model'}
        </button>
      </div>
    </div>
    {message && <p className={styles.message} role="status">{message}</p>}
    {!model ? <p className={styles.empty}>Loading data model… <button onClick={() => void load()}>Retry</button></p> :
    <div className={styles.body}>
      <aside className={styles.sidebar}>
        <button className={styles.overviewLink + (tab === 'overview' ? ' ' + styles.active : '')} onClick={() => setTab('overview')}>▦ Schema overview</button>
        <div className={styles.sideHead}><strong>Entities</strong><button onClick={openAdd} aria-label="Add entity"><WorkspaceIcon name="plus" /></button></div>
        <input aria-label="Search entities" placeholder="Search entities" value={search} onChange={e => setSearch(e.target.value)} />
        <div className={styles.entityList}>
          {visible.map(e => <button className={tab !== 'overview' && entity?.id === e.id ? styles.active : ''} key={e.id}
            onClick={() => { setActiveId(e.id); setTab('fields'); }}>
            <WorkspaceIcon name="database" /><span>{e.name}</span><small>{e.fields.length}</small>
          </button>)}
          {!visible.length && <p className={styles.empty}>No entities found.</p>}
        </div>
      </aside>
      <div className={styles.content}>
        <nav className={styles.tabs} aria-label="Data designer sections">
          {(['overview', 'fields', 'access', 'relations', 'build'] as const).map(item => <button key={item}
            aria-current={tab === item ? 'page' : undefined} className={tab === item ? styles.current : ''}
            onClick={() => setTab(item)}>{item === 'relations' ? 'Relationships' : item === 'build' ? 'Build & files' : item[0].toUpperCase() + item.slice(1)}</button>)}
        </nav>
        <div className={styles.contentBody}>
          <fieldset disabled={saving || previewing} className={styles.fieldset}>
          {tab === 'overview' && <>
            <div className={styles.titleRow}><div><span className={styles.kicker}>Structure</span><h2>Schema overview</h2>
              <p>Explore entities and their relationships. Select a table to edit its fields.</p></div>
              <button onClick={openAdd}><WorkspaceIcon name="plus" /> Add entity</button></div>
            <div className={styles.stats}><span><strong>{model.entities.length}</strong> entities</span>
              <span><strong>{model.entities.reduce((n, e) => n + e.fields.length, 0)}</strong> fields</span>
              <span><strong>{model.relationships.length}</strong> relationships</span></div>
            {model.entities.length ? <DataModelDiagram model={model} onSelect={id => { setActiveId(id); setTab('fields'); }} /> :
              <div className={styles.emptyState}><span className={styles.emptySymbol}>▦</span><h2>Start with an entity</h2>
                <p>Define a table, add its fields, then connect it to other entities.</p><button onClick={openAdd}>Create first entity</button></div>}
            {!!model.entities.length && <div className={styles.entityCards}>
              {model.entities.map(e => <button key={e.id} onClick={() => { setActiveId(e.id); setTab('fields'); }}>
                <WorkspaceIcon name="database" /><span><strong>{e.name}</strong><small>{e.fields.length} fields · Edit entity</small></span>
              </button>)}
            </div>}
            <div className={styles.guide}><strong>Design your data</strong><span>1 · Create entities</span><span>2 · Define fields</span><span>3 · Connect relationships</span><span>4 · Set API access</span></div>
          </>}
          {tab === 'fields' && (entity ? <>
            <div className={styles.titleRow}><div><span className={styles.kicker}>Entity settings</span><h2>{entity.name || 'Entity'}</h2><p>Define the fields stored for this entity.</p></div>
              <button className="secondary" onClick={() => {
                if (confirm('Remove this entity and its relationships?')) { edit(removeEntity(model, entity.id)); setActiveId(null); }
              }}>Remove entity</button></div>
            <label>Entity name<input value={entity.name} onChange={e => entityEdit(entity.id, item => ({ ...item, name: e.target.value }))} /></label>
            <div className={styles.fieldHeading}><strong>Fields</strong><span>{entity.fields.length} defined</span></div>
            <p>A system ID is generated automatically. Add business fields and mark values unique when needed.</p>
            <div className={styles.fieldList}>
              {entity.fields.map(field => <div className={styles.fieldRow} key={field.id}>
                <label>Field name<input value={field.name} onChange={e => fieldEdit(entity.id, field.id, f => ({ ...f, name: e.target.value }))} /></label>
                <label>Type<select aria-label="Type" value={field.type} onChange={e => fieldEdit(entity.id, field.id, f => ({ ...f, type: e.target.value as FieldType,
                  values: e.target.value === 'enum' ? [] : undefined }))}>
                  {fieldTypes.map(type => <option key={type}>{type}</option>)}</select></label>
                {(['required', 'unique'] as const).map(key => <label className={styles.check} key={key}>
                  <input type="checkbox" checked={field[key]} onChange={e => fieldEdit(entity.id, field.id, f => ({ ...f, [key]: e.target.checked }))} />{key}</label>)}
                <button className="secondary" aria-label={'Remove ' + field.name} onClick={() => edit(removeField(model, entity.id, field.id))}>×</button>
                {field.type === 'enum' && <label className={styles.choices}>Allowed values · separate with commas
                  <input placeholder="BOOKS, CLOTHING, ELECTRONICS" value={(field.values ?? []).join(',')}
                    onChange={e => fieldEdit(entity.id, field.id, f => ({ ...f, values: e.target.value.split(',').map(v => v.trimStart()) }))}
                    onBlur={() => fieldEdit(entity.id, field.id, f => ({ ...f, values: f.values?.map(v => v.trim()) }))} />
                  <small>{field.required ? 'A listed value is required.' : 'A listed value or null is allowed.'} Values are case-sensitive.</small>
                </label>}
              </div>)}
            </div>
            <button className="secondary" onClick={() => entityEdit(entity.id, e => {
              let index = 1;
              while (e.fields.some(f => f.name.toLowerCase() === 'field' + index)) index++;
              return { ...e, fields: [...e.fields,
                { id: crypto.randomUUID(), name: 'field' + index, type: 'string', required: true, unique: false }] };
            })}>
              <WorkspaceIcon name="plus" /> Add field</button>
          </> : <div className={styles.empty}><h2>Start your schema</h2><p>Add an entity to define its fields and API.</p><button onClick={openAdd}>Add entity</button></div>)}
          {tab === 'access' && (entity ? <>
            <div className={styles.titleRow}><div><h2>{entity.name} · API access</h2><p>Configure operations for the selected entity.</p></div></div>
            <label className={styles.check}><input type="checkbox" checked={entity.authEnabled}
              onChange={e => entityEdit(entity.id, item => ({ ...item, authEnabled: e.target.checked }))} /> JWT authentication</label>
            <p>Access defaults to deny. Public access permits anonymous requests.</p>
            {operations.map(op => <div className={styles.operation} key={op}>
              <label className={styles.check}><input type="checkbox" checked={entity.operations.includes(op)}
                onChange={e => entityEdit(entity.id, item => ({ ...item, operations: e.target.checked ? [...item.operations, op] : item.operations.filter(v => v !== op) }))} />{op}</label>
              <select aria-label={op + ' access'} disabled={!entity.operations.includes(op)} value={entity.access?.[op] ?? 'deny'}
                onChange={e => entityEdit(entity.id, item => ({ ...item, access: { ...item.access, [op]: e.target.value as AccessMode } }))}>
                {accessModes.map(mode => <option key={mode} disabled={mode === 'authenticated' && !entity.authEnabled}>{mode}</option>)}
              </select>
            </div>)}
          </> : <p className={styles.empty}>Select or add an entity first.</p>)}
          {tab === 'relations' && <>
            <h2>Relationships</h2><p>Connect matching fields to a unique target.</p>
            <div className={styles.relationForm}>
              <label>Source field<select value={source} onChange={e => setSource(e.target.value)}><option value="">Select source</option>
                {fields.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}</select></label>
              <label>Target field<select value={target} onChange={e => setTarget(e.target.value)}><option value="">Select target</option>
                {fields.filter(f => f.unique).map(f => <option key={f.key} value={f.key}>{f.label}</option>)}</select></label>
              <label>On delete<select value={rule} onChange={e => setRule(e.target.value as DeleteRule)}>{deleteRules.map(r => <option key={r}>{r}</option>)}</select></label>
              <button disabled={!source || !target} onClick={addRelationship}>Add relationship</button>
            </div>
            {model.relationships.map(r => <div className={styles.operation} key={r.id}>
              <span>{fields.find(f => f.key === JSON.stringify([r.sourceEntityId, r.sourceFieldId]))?.label ?? 'Missing'} → {fields.find(f => f.key === JSON.stringify([r.targetEntityId, r.targetFieldId]))?.label ?? 'Missing'} · {r.onDelete}</span>
              <button className="secondary" onClick={() => edit({ ...model, relationships: model.relationships.filter(v => v.id !== r.id) })}>Remove</button>
            </div>)}
          </>}
          {tab === 'build' && <>
            <h2>Build & files</h2><p>Generate source and review the initial migration for the saved model.</p>
            <button className="secondary" disabled={dirty || conflict || previewing} onClick={() => void generatePreview()}>
              {previewing ? 'Generating…' : 'Preview source'}</button>
            <LocalBuild projectId={projectId} token={token} disabled={dirty || conflict || saving || previewing} />
            {preview && <div className={styles.preview}><label>Source file<select value={previewPath} onChange={e => setPreviewPath(e.target.value)}>
              {preview.files.map(file => <option key={file.path}>{file.path}</option>)}</select></label>
              <pre><code>{preview.files.find(file => file.path === previewPath)?.content}</code></pre></div>}
          </>}
          </fieldset>
        </div>
      </div>
    </div>}
    {adding && <div className={styles.modalBackdrop} onMouseDown={e => { if (e.target === e.currentTarget) setAdding(false); }}>
      <form className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="new-entity-title"
        onKeyDown={e => { if (e.key === 'Escape') setAdding(false); }}
        onSubmit={e => { e.preventDefault(); addEntity(); }}>
        <span className={styles.kicker}>Schema workspace</span><h2 id="new-entity-title">Create an entity</h2>
        <p>Give the table a name, such as Customer or Order.</p>
        <label>Entity name<input autoFocus value={newName} onChange={e => setNewName(e.target.value)} placeholder="Customer" maxLength={63} required /></label>
        {nameError && <p role="alert">{nameError}</p>}
        <div className={styles.actions}><button type="button" className="secondary" onClick={() => setAdding(false)}>Cancel</button>
          <button type="submit">Create entity</button></div>
      </form></div>}
  </section>;
}
