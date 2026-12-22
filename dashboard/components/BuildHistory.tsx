'use client';

import { useEffect, useState } from 'react';
import { request } from '../lib/api';
import { isActiveBuild, type Build } from '../lib/local-build';
import styles from './ProjectWorkspace.module.css';

type BuildSummary = Omit<Build, 'files'> & { createdAt: string; updatedAt: string };

const statusLabel: Record<Build['status'], string> = {
  pending: 'Queued', running: 'Running', completed: 'Export ready', failed: 'Failed',
};

export function BuildHistory({ projectId, token }: { projectId: string; token: string }) {
  const [builds, setBuilds] = useState<BuildSummary[]>();
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState<string>();
  const endpoint = '/projects/' + encodeURIComponent(projectId) + '/builds';

  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const current = await request<BuildSummary[]>(endpoint, { token });
        if (disposed) return;
        setError('');
        setBuilds(current);
        if (current.some(isActiveBuild)) timer = setTimeout(() => void poll(), 2500);
      } catch (cause) {
        if (!disposed) setError('Could not load build history. ' + (cause as Error).message);
      }
    };
    void poll();
    return () => { disposed = true; clearTimeout(timer); };
  }, [endpoint, token, refresh]);

  async function download(id: string) {
    setExporting(id);
    try {
      const job = await request<Build>(endpoint + '/' + encodeURIComponent(id), { token });
      if (!job.files?.length) throw new Error('Build files are unavailable.');
      const url = URL.createObjectURL(new Blob([JSON.stringify(job.files, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url; link.download = 'arcline-build-' + id + '.json'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setExporting(undefined);
    }
  }

  return <section className={styles.history} aria-label="Project build history">
    <header>
      <div><h2>Recent builds</h2><p>View the latest 25 builds for this project. Export ready means the build produced files.</p></div>
      <button type="button" className="secondary" onClick={() => setRefresh(value => value + 1)}>Refresh</button>
    </header>
    {error && <p role="alert">{error}</p>}
    {!builds && !error && <p role="status">Loading builds…</p>}
    {builds?.length === 0 && <p>Start a build from Composition Lab or Data Designer to see it here.</p>}
    {!!builds?.length && <ul>
      {builds.map(build => <li key={build.id}>
        <div><strong>{statusLabel[build.status] ?? build.status}</strong>
          <span>Revision {build.revision} · <time dateTime={build.createdAt}>{new Date(build.createdAt).toLocaleString()}</time></span>
          {build.error && <p>{build.error}</p>}
          <details><summary>Build identifier</summary><code>{build.id}</code></details>
        </div>
        {build.status === 'completed' && <button type="button" className="secondary" disabled={!!exporting}
          onClick={() => void download(build.id)}>{exporting === build.id ? 'Preparing export…' : 'Download files (JSON)'}</button>}
      </li>)}
    </ul>}
  </section>;
}
