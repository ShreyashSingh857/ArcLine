'use client';

import { useId, useState, type FormEvent } from 'react';
import type { CatalogModule } from '../lib/catalog';
import { dashboardImplementations, isDashboardImplementation } from '../lib/dashboard-node-settings';
import { hubRequest, type HubModule } from '../lib/modulehub-api';
import styles from './DashboardNodeSettings.module.css';

type Props = {
  token: string;
  catalog: CatalogModule[];
  selectedVersionId: string | null;
  onSelectVersion: (versionId: string | null) => void;
  onModuleUploaded: (module: CatalogModule) => void;
};

export function DashboardNodeSettings({ token, catalog, selectedVersionId, onSelectVersion, onModuleUploaded }: Props) {
  const helpId = useId();
  const [showUpload, setShowUpload] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const choices = dashboardImplementations(catalog);
  const selected = choices.find(item => item.versionId === selectedVersionId);
  const hasCommerce = choices.some(item => item.manifest?.id === 'commerce.storefront');
  const hasLogs = choices.some(item => item.manifest?.type === 'ui.dashboard.logs');

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const body = new FormData(event.currentTarget);
    const file = body.get('file');
    setError('');
    setNotice('');
    if (!(file instanceof File) || !file.size || file.size > 8 * 1024 * 1024) {
      setError('Choose a nonempty module ZIP, up to 8 MB.');
      return;
    }
    setBusy(true);
    try {
      const item = await hubRequest<HubModule>(token, '/modules', { method: 'POST', body });
      onModuleUploaded(item);
      setShowUpload(false);
      if (isDashboardImplementation(item)) {
        onSelectVersion(item.versionId);
        setNotice('Uploaded and selected. Save the Blueprint to keep your choice.');
      } else {
        setNotice('Uploaded to ModuleHub. This Dashboard node accepts UI and dashboard modules, so its selection is unchanged.');
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Dashboard module upload failed.');
    } finally {
      setBusy(false);
    }
  }

  return <div className={styles.settings}>
    <label>Dashboard type
      <select value={selectedVersionId ?? ''} aria-describedby={helpId} disabled={busy}
        onChange={event => onSelectVersion(event.target.value || null)}>
        <option value="">Choose a dashboard module</option>
        {selectedVersionId && !selected && <option value={selectedVersionId} disabled>Saved dashboard unavailable</option>}
        {choices.length > 0 && <optgroup label="Published modules">
          {choices.map(item => <option key={item.versionId} value={item.versionId}>{item.name} · v{item.version}</option>)}
        </optgroup>}
        <optgroup label="Design options">
          {!hasCommerce && <option value="preview-commerce" disabled>Commerce storefront — requires an upload</option>}
          {!hasLogs && <option value="preview-logs" disabled>Logs dashboard — requires an upload</option>}
          <option value="planned-custom" disabled>Create custom dashboard — planned</option>
        </optgroup>
      </select>
    </label>
    <p id={helpId}>{selected
      ? 'This node uses the selected version from ModuleHub.'
      : selectedVersionId
        ? 'Choose another module or clear this selection.'
        : 'Choose a published module or upload one from this node.'}</p>
    <button type="button" className="secondary" disabled={busy} aria-expanded={showUpload}
      onClick={() => { setShowUpload(open => !open); setError(''); setNotice(''); }}>
      {showUpload ? 'Close upload' : 'Upload a custom dashboard module'}
    </button>
    {showUpload && <form className={styles.upload} onSubmit={upload} aria-label="Upload dashboard module">
      <fieldset disabled={busy}>
        <legend>Upload to ModuleHub</legend>
        <p>Include <code>arc-module.json</code> at the ZIP root. Use a UI or dashboard type, such as <code>ui.dashboard</code>.</p>
        <label>Module name<input name="name" required maxLength={120} /></label>
        <label>Description<textarea name="description" rows={2} required maxLength={2000} /></label>
        <label>Manifest version<input name="version" required defaultValue="1.0.0" maxLength={80} /></label>
        <label>Visibility<select name="visibility" defaultValue="public">
          <option value="public">Public to signed-in users</option>
          <option value="private">Private to you</option>
        </select></label>
        <label>Module ZIP<input type="file" name="file" accept=".zip,application/zip" required /></label>
        <button type="submit">{busy ? 'Uploading…' : 'Upload to ModuleHub'}</button>
      </fieldset>
    </form>}
    {error && <p className={styles.error} role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
  </div>;
}
