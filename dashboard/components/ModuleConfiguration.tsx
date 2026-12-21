'use client';

import { useState } from 'react';
import styles from './BlueprintEditor.module.css';

export function ModuleConfiguration({ initial, onApply }: { initial: Record<string, unknown>; onApply: (json: string) => void }) {
  const [rows, setRows] = useState(() => Object.entries(initial).map(([key, value]) => ({ key, value: JSON.stringify(value) ?? 'null' })));
  const [json, setJson] = useState(JSON.stringify(initial, null, 2));
  const [mode, setMode] = useState<'fields' | 'json'>('fields');
  const [error, setError] = useState('');
  function serialize() {
    const result: Record<string, unknown> = Object.create(null);
    for (const row of rows) {
      const key = row.key.trim();
      if (!key || Object.hasOwn(result, key)) throw new Error('Setting names must be unique and nonempty.');
      try { result[key] = JSON.parse(row.value); } catch { result[key] = row.value; }
    }
    return JSON.stringify(result, null, 2);
  }
  function switchMode() {
    try {
      if (mode === 'fields') { setJson(serialize()); setMode('json'); }
      else {
        const value: unknown = JSON.parse(json);
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Configuration must be an object.');
        setRows(Object.entries(value).map(([key, item]) => ({ key, value: JSON.stringify(item) })));
        setMode('fields');
      }
      setError('');
    } catch (e) { setError((e as Error).message); }
  }
  return <div className={styles.config}>
    <div className={styles.configHeader}><strong>Configuration</strong>
      <button className="secondary" onClick={switchMode}>{mode === 'fields' ? 'JSON' : 'Fields'}</button></div>
    {mode === 'fields' ? <>
      {rows.map((row, i) => <div className={styles.configRow} key={i}>
        <input aria-label="Setting name" placeholder="Name" value={row.key} onChange={e => setRows(current => current.map((r, j) => j === i ? { ...r, key: e.target.value } : r))} />
        <input aria-label="Setting value" placeholder="Value" value={row.value} onChange={e => setRows(current => current.map((r, j) => j === i ? { ...r, value: e.target.value } : r))} />
        <button className="secondary" aria-label="Remove setting" onClick={() => setRows(current => current.filter((_, j) => j !== i))}>×</button>
      </div>)}
      <button className="secondary" onClick={() => setRows(current => [...current, { key: '', value: '""' }])}>+ Setting</button>
    </> : <textarea aria-label="Configuration JSON" rows={9} value={json} onChange={e => setJson(e.target.value)} />}
    {error && <p role="alert">{error}</p>}
    <button onClick={() => { try { const next = mode === 'fields' ? serialize() : json; setError(''); onApply(next); } catch (e) { setError((e as Error).message); } }}>Apply settings</button>
  </div>;
}
