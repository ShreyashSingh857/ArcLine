'use client';

import { useEffect, useRef, useState } from 'react';
import { request } from '../lib/api';
import type { DataModel } from '../lib/data-model';
import { customPostgresSchema, maxSchemaFileBytes, postgresConfig, postgresSchema, savedPostgresSchema } from '../lib/postgres-node-settings';
import styles from './PostgresNodeSettings.module.css';

type Props = {
  projectId: string;
  token: string;
  config: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
  onOpenDataDesigner: () => void;
  connector: boolean;
  dataModelRefreshKey: number;
};

type ModelLookup =
  | { status: 'loading' }
  | { status: 'loaded'; model: DataModel | null }
  | { status: 'error' };

type SettingKey = 'connectionMode' | 'schema' | 'poolMax' | 'timeoutMs' | 'databaseName';

export function PostgresNodeSettings({
  projectId, token, config, onChange, onOpenDataDesigner, connector, dataModelRefreshKey,
}: Props) {
  const [lookup, setLookup] = useState<ModelLookup>({ status: 'loading' });
  const [refresh, setRefresh] = useState(0);
  const [selectingFile, setSelectingFile] = useState(false);
  const [readingFile, setReadingFile] = useState(false);
  const [fileError, setFileError] = useState('');
  const latest = useRef({ config, onChange });
  const fileRead = useRef(0);

  useEffect(() => { latest.current = { config, onChange }; }, [config, onChange]);
  useEffect(() => () => { fileRead.current++; }, []);

  useEffect(() => {
    if (connector) return;
    let active = true;
    setLookup({ status: 'loading' });
    request<DataModel | null>('/projects/' + projectId + '/data-model', { token })
      .then(model => { if (active) setLookup({ status: 'loaded', model }); })
      .catch(() => { if (active) setLookup({ status: 'error' }); });
    return () => { active = false; };
  }, [projectId, token, connector, dataModelRefreshKey, refresh]);

  const settings = postgresConfig(config);
  const connection = settings.connectionMode === 'pool' || settings.connectionMode === 'direct'
    ? settings.connectionMode : 'default';
  const schema = postgresSchema(settings.schema);
  const saved = lookup.status === 'loaded' ? savedPostgresSchema(lookup.model) : null;
  const selectedSavedRevision = schema?.kind === 'saved-model' ? schema.revision : null;
  const unavailableRevision = selectedSavedRevision !== null && saved?.revision !== selectedSavedRevision;
  const schemaSource = selectingFile || schema?.kind === 'custom-sql'
    ? 'custom' : selectedSavedRevision === null ? '' : 'saved:' + selectedSavedRevision;

  function changeSetting(key: SettingKey, value?: unknown) {
    const current = latest.current;
    const next = { ...postgresConfig(current.config) };
    if (value === undefined) delete next[key];
    else next[key] = value;
    current.onChange({ ...current.config, postgres: next });
  }

  function chooseSchema(source: string) {
    fileRead.current++;
    setReadingFile(false);
    setFileError('');
    setSelectingFile(source === 'custom');
    if (source === '') changeSetting('schema');
    else if (saved && source === 'saved:' + saved.revision) changeSetting('schema', { kind: 'saved-model', revision: saved.revision });
  }

  async function attachSchema(file?: File) {
    if (!file) return;
    const read = ++fileRead.current;
    setFileError('');
    setReadingFile(true);
    try {
      if (file.size > maxSchemaFileBytes) throw new Error('Choose a SQL file up to 8 KB.');
      const next = customPostgresSchema(file.name, new Uint8Array(await file.arrayBuffer()));
      if (read !== fileRead.current) return;
      changeSetting('schema', next);
      setSelectingFile(false);
    } catch (error) {
      if (read === fileRead.current) setFileError(error instanceof Error ? error.message : 'Could not read the SQL file.');
    } finally {
      if (read === fileRead.current) setReadingFile(false);
    }
  }

  return <section className={styles.settings} aria-label={connector ? 'PostgreSQL connector settings' : 'PostgreSQL settings'}>
    <h3>{connector ? 'Connector settings' : 'PostgreSQL settings'}</h3>
    <label>Connection mode
      <select value={connection} onChange={event => changeSetting('connectionMode', event.target.value)}>
        <option value="default">Use module default</option>
        <option value="pool">Connection pool</option>
        <option value="direct">Direct connection</option>
      </select>
    </label>
    {connector ? <>
      <p>Place this connector between PostgreSQL and the service that needs database access.</p>
      {connection !== 'direct' && <label>Maximum pool connections
        <input type="number" min={1} max={100} placeholder="Use module default"
          value={typeof settings.poolMax === 'number' ? settings.poolMax : ''}
          onChange={event => {
            const input = event.currentTarget;
            if (!input.value) changeSetting('poolMax');
            else if (input.validity.valid) changeSetting('poolMax', input.valueAsNumber);
          }} />
      </label>}
      <label>Connection timeout (ms)
        <input type="number" min={1} max={60000} placeholder="Use module default"
          value={typeof settings.timeoutMs === 'number' ? settings.timeoutMs : ''}
          onChange={event => {
            const input = event.currentTarget;
            if (!input.value) changeSetting('timeoutMs');
            else if (input.validity.valid) changeSetting('timeoutMs', input.valueAsNumber);
          }} />
      </label>
    </> : <>
      <label>Database name
        <input type="text" maxLength={63} placeholder="Use module default"
          value={typeof settings.databaseName === 'string' ? settings.databaseName : ''}
          onChange={event => changeSetting('databaseName', event.target.value || undefined)} />
      </label>
      <label>Schema source
        <select value={schemaSource} onChange={event => chooseSchema(event.target.value)}>
          <option value="">No schema selected</option>
          {unavailableRevision && <option value={'saved:' + selectedSavedRevision} disabled>
            Project data model (revision {selectedSavedRevision})
          </option>}
          {saved && <option value={'saved:' + saved.revision}>
            Project data model (revision {saved.revision} · {saved.entityCount} {saved.entityCount === 1 ? 'entity' : 'entities'})
          </option>}
          <option value="custom">Attach custom SQL</option>
        </select>
      </label>
      {lookup.status === 'loading' && <p role="status">Looking for a saved data model…</p>}
      {lookup.status === 'error' && <div className={styles.actions}>
        <p role="status">Could not load the saved data model.</p>
        <button type="button" className="secondary" onClick={() => setRefresh(value => value + 1)}>Retry</button>
      </div>}
      {lookup.status === 'loaded' && unavailableRevision && <p className={styles.notice} role="status">
        Revision {selectedSavedRevision} is no longer the current saved model. {saved ? 'Select revision ' + saved.revision + ' to update this node.' : 'Save a model with at least one entity in Data Designer.'}
      </p>}
      {lookup.status === 'loaded' && !saved && selectedSavedRevision === null &&
        <p>Save at least one entity in Data Designer to use a project schema here.</p>}
      <button type="button" className="secondary" onClick={onOpenDataDesigner}>
        {lookup.status === 'loaded' && !saved ? 'Create a data model' : 'Open Data Designer'}
      </button>
      {schemaSource === 'custom' && <div className={styles.attachment}>
        <label>{schema?.kind === 'custom-sql' ? 'Replace SQL file' : 'Choose SQL file'}
          <input type="file" accept=".sql" disabled={readingFile} onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            void attachSchema(file);
          }} />
        </label>
        {readingFile && <p role="status">Reading SQL file…</p>}
        {fileError && <p className={styles.notice} role="alert">{fileError}</p>}
        {schema?.kind === 'custom-sql' && <details>
          <summary>Preview {schema.fileName}</summary>
          <pre>{schema.sql}</pre>
        </details>}
        {selectingFile && schema?.kind !== 'custom-sql' && <>
          <p>Choose a file to confirm this selection.</p>
          <button type="button" className="secondary" onClick={() => {
            fileRead.current++;
            setReadingFile(false);
            setFileError('');
            setSelectingFile(false);
          }}>Cancel attachment</button>
        </>}
        <p>SQL is stored with the Blueprint as a draft. This action does not run it.</p>
      </div>}
    </>}
    <p>Save the Blueprint to keep these settings. Runtime support depends on the selected module.</p>
  </section>;
}
