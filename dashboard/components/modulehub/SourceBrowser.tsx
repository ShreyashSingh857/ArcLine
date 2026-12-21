'use client';

import { useEffect, useState } from 'react';
import { hubRequest, type HubModule } from '../../lib/modulehub-api';
import styles from './ModuleHub.module.css';

type Entry = { path: string; bytes: number };
type Preview = { path: string; kind: 'binary' | 'large' } | { path: string; kind: 'text'; text: string };

export function SourceBrowser({ module, token }: { module: HubModule; token: string }) {
  const [files, setFiles] = useState<Entry[]>();
  const [folder, setFolder] = useState('');
  const [file, setFile] = useState(module.manifest?.entrypoint ?? '');
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState('');
  const [fileError, setFileError] = useState('');
  const endpoint = '/modules/' + encodeURIComponent(module.id) + '/code';
  useEffect(() => {
    let active = true;
    hubRequest<{ files: Entry[] }>(token, endpoint).then(result => { if (active) setFiles(result.files); })
      .catch(error => { if (active) setError(error.message); });
    return () => { active = false; };
  }, [endpoint, token]);
  useEffect(() => {
    if (!file) return;
    let active = true;
    setPreview(undefined); setFileError('');
    hubRequest<Preview>(token, endpoint + '?path=' + encodeURIComponent(file))
      .then(result => { if (active) setPreview(result); })
      .catch(error => { if (active) setFileError(error.message); });
    return () => { active = false; };
  }, [endpoint, file, token]);

  const directories = new Set<string>();
  const visibleFiles: Entry[] = [];
  for (const entry of files ?? []) {
    if (!entry.path.startsWith(folder)) continue;
    const relative = entry.path.slice(folder.length);
    const separator = relative.indexOf('/');
    if (separator >= 0) directories.add(relative.slice(0, separator));
    else visibleFiles.push(entry);
  }
  const parts = folder.split('/').filter(Boolean);
  if (error) return <p role="alert">{error}</p>;
  if (!files) return <p role="status">Loading source files…</p>;
  return <div className={styles.source}>
    <div className={styles.files}>
      <nav aria-label="Source folders" className={styles.breadcrumbs}>
        <button onClick={() => setFolder('')}>Files</button>
        {parts.map((part, i) => <button key={i} onClick={() => setFolder(parts.slice(0, i + 1).join('/') + '/')}>{part}</button>)}
      </nav>
      {[...directories].sort().map(dir => <button key={'dir:' + dir} className={styles.file}
        onClick={() => setFolder(folder + dir + '/')}>{dir}/</button>)}
      {visibleFiles.map(entry => <button key={entry.path} className={styles.file}
        aria-pressed={file === entry.path} onClick={() => setFile(entry.path)}>{entry.path.slice(folder.length)}</button>)}
    </div>
    <section className={styles.preview} aria-label="File preview">
      {file && <h3>{file}</h3>}
      {fileError ? <p role="alert">{fileError}</p> : !file ? <p>Choose a file to read its source.</p> :
        !preview || preview.path !== file ? <p role="status">Loading file…</p> :
          preview.kind === 'text' ? <pre tabIndex={0}><code>{preview.text}</code></pre> :
            <p>{preview.kind === 'large' ? 'This file exceeds the preview size limit.' : 'This binary file has no text preview.'} You can download the source ZIP.</p>}
    </section>
  </div>;
}
