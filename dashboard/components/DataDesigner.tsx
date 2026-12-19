'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiError, request } from '../lib/api';
import { LocalBuild } from './LocalBuild';
import { accessModes, deleteRules, fieldTypes, operations, newEntity, removeEntity, removeField, validateModel,
  type AccessMode, type DataModel, type DeleteRule, type FieldType, type ModelEntity, type ModelField, type ModelRelationship } from '../lib/data-model';

type GenerationPreview = { revision: number; files: { path: string; content: string }[] };

export function DataDesigner({ projectId, token }: { projectId: string; token: string }) {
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
  const path = '/projects/' + projectId + '/data-model';
  const load = useCallback(async () => {
    try {
      const result = await request<DataModel>(path, { token });
      setModel(result); setDirty(false); setConflict(false); setMessage(''); setPreview(null);
    } catch (e) { setMessage((e as Error).message); }
  }, [path, token]);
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
      setModel(saved); setDirty(false); setConflict(false); setMessage('Data model saved.'); setPreview(null);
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
    if (!from || !to || source === target || from.field.type !== to.field.type || !to.field.unique ||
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
  return <section className="panel" aria-label="Data designer">
    <h2>Data designer</h2>
    {message && <p role="status">{message}</p>}
    {!model ? <button onClick={() => void load()}>Load data model</button> : <>
      <p>Revision {model.revision}{dirty ? ' · unsaved' : ''}</p>
      <button disabled={!dirty || saving || conflict} onClick={() => void save()}>Save data model</button>{' '}
      <button className="secondary" disabled={dirty || conflict || saving || previewing} onClick={() => void generatePreview()}>{previewing ? 'Generating…' : 'Preview generated files'}</button>{' '}
      {dirty && <p>Save your changes before generating a preview.</p>}
      {preview && <section aria-label="Generation preview">
        <h3>Generated files · revision {preview.revision}</h3>
        {preview.files.length ? <>
          <label>File<select value={previewPath} onChange={e => setPreviewPath(e.target.value)}>
            {preview.files.map(file => <option key={file.path} value={file.path}>{file.path}</option>)}
          </select></label>
          <pre style={{ overflow: 'auto', maxHeight: '32rem' }}><code>{preview.files.find(file => file.path === previewPath)?.content}</code></pre>
        </> : <p>No files generated.</p>}
      </section>}
      <button className="secondary" disabled={saving || previewing} onClick={() => { if (!dirty || confirm('Discard unsaved model changes?')) void load(); }}>Reload</button>{' '}
      <button disabled={saving || previewing} onClick={() => edit({ ...model, entities: [...model.entities, newEntity(crypto.randomUUID(), 'Entity' + (model.entities.length + 1))] })}>Add entity</button>
      <LocalBuild projectId={projectId} token={token} disabled={dirty || conflict || saving || previewing} />
      <fieldset disabled={saving || previewing}>
        {model.entities.map(entity => <fieldset key={entity.id}>
          <legend>{entity.name || 'Entity'}</legend>
          <label>Entity name<input value={entity.name} onChange={e => entityEdit(entity.id, item => ({ ...item, name: e.target.value }))} /></label>
          <label><input type="checkbox" checked={entity.authEnabled} onChange={e => entityEdit(entity.id, item => ({ ...item, authEnabled: e.target.checked }))} /> JWT authentication</label>
          <p>JWT establishes identity. Set access separately for each operation. Access defaults to deny.</p>
          {!entity.authEnabled && <p role="alert">JWT is disabled. Authenticated access requires JWT to be enabled.</p>}
          <p>Enabled API operations</p>
          {operations.map(op => <label key={op}><input type="checkbox" checked={entity.operations.includes(op)}
            onChange={e => entityEdit(entity.id, item => ({ ...item, operations: e.target.checked ? [...item.operations, op] : item.operations.filter(v => v !== op) }))} /> {op}</label>)}
          {entity.operations.map(op => <label key={op}>{op} access
            <select value={entity.access?.[op] ?? 'deny'} onChange={e => entityEdit(entity.id, item => ({
              ...item, access: { ...item.access, [op]: e.target.value as AccessMode }
            }))}>
              {accessModes.map(mode => <option key={mode} disabled={mode === 'authenticated' && !entity.authEnabled}>{mode}</option>)}
            </select>
          </label>)}
          {entity.operations.some(op => entity.access?.[op] === 'public') && <p role="alert">Public operations allow unauthenticated access.</p>}
          {entity.fields.map(field => <fieldset key={field.id}>
            <legend>{field.name || 'Field'}</legend>
            <label>Field name<input value={field.name} onChange={e => fieldEdit(entity.id, field.id, f => ({ ...f, name: e.target.value }))} /></label>
            <label>Type<select value={field.type} onChange={e => fieldEdit(entity.id, field.id, f => ({ ...f, type: e.target.value as FieldType }))}>
              {fieldTypes.map(type => <option key={type}>{type}</option>)}</select></label>
            {(['required', 'unique'] as const).map(key => <label key={key}><input type="checkbox" checked={field[key]}
              onChange={e => fieldEdit(entity.id, field.id, f => ({ ...f, [key]: e.target.checked }))} /> {key}</label>)}
            <button className="secondary" onClick={() => { if (confirm('Remove field and its relationships?')) edit(removeField(model, entity.id, field.id)); }}>Remove field</button>
          </fieldset>)}
          <button onClick={() => entityEdit(entity.id, e => ({ ...e, fields: [...e.fields,
            { id: crypto.randomUUID(), name: 'field' + (e.fields.length + 1), type: 'string', required: true, unique: false }] }))}>Add field</button>{' '}
          <button className="secondary" onClick={() => { if (confirm('Remove entity and its relationships?')) edit(removeEntity(model, entity.id)); }}>Remove entity</button>
        </fieldset>)}
        <h3>Relationships</h3>
        <label>Source field<select value={source} onChange={e => setSource(e.target.value)}><option value="">Select source</option>
          {fields.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}</select></label>
        <label>Target field<select value={target} onChange={e => setTarget(e.target.value)}><option value="">Select target</option>
          {fields.filter(f => f.unique).map(f => <option key={f.key} value={f.key}>{f.label}</option>)}</select></label>
        <label>On delete<select value={rule} onChange={e => setRule(e.target.value as DeleteRule)}>{deleteRules.map(r => <option key={r}>{r}</option>)}</select></label>
        <button disabled={!source || !target} onClick={addRelationship}>Add relationship</button>
        <ul>{model.relationships.map(r => <li key={r.id}>
          {fields.find(f => f.key === JSON.stringify([r.sourceEntityId, r.sourceFieldId]))?.label ?? 'Missing field'} → {fields.find(f => f.key === JSON.stringify([r.targetEntityId, r.targetFieldId]))?.label ?? 'Missing field'} ({r.onDelete}){' '}
          <button className="secondary" onClick={() => edit({ ...model, relationships: model.relationships.filter(v => v.id !== r.id) })}>Remove</button>
        </li>)}</ul>
      </fieldset>
    </>}
  </section>;
}
