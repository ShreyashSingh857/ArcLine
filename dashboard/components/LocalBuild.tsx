'use client';

import { useEffect, useState } from 'react';
import { request } from '../lib/api';
import { isActiveBuild, type Build } from '../lib/local-build';

export function LocalBuild({ projectId, token, disabled }: { projectId: string; token: string; disabled: boolean }) {
  const [build, setBuild] = useState<Build | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const [pollAttempt, setPollAttempt] = useState(0);
  const [selectedPath, setSelectedPath] = useState('');
  const activeId = isActiveBuild(build) ? build!.id : null;
  useEffect(() => {
    if (!activeId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const result = await request<Build>('/projects/' + projectId + '/builds/' + activeId, { token });
        if (cancelled) return;
        setBuild(result);
        if (isActiveBuild(result)) timer = setTimeout(() => void poll(), 1500);
      } catch (e) {
        if (!cancelled) setError('Could not refresh build status. ' + (e as Error).message);
      }
    };
    timer = setTimeout(() => void poll(), 1500);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [activeId, projectId, token, pollAttempt]);

  async function start() {
    setStarting(true); setError('');
    try {
      setSelectedPath('');
      setBuild(await request<Build>('/projects/' + projectId + '/builds', { method: 'POST', token }));
    } catch (e) { setError((e as Error).message); }
    finally { setStarting(false); }
  }
  return <section aria-label="Local build">
    <h3>Local build</h3>
    <p>Build the saved model locally. Review generated migrations before applying them to any database. This does not deploy your app.</p>
    <button disabled={disabled || starting || !!activeId} onClick={() => void start()}>{starting ? 'Starting…' : 'Start local build'}</button>
    {disabled && <p>Save or reload the data model before starting a build.</p>}
    {build && <div role="status">
      <p>Build {build.id} · revision {build.revision} · {build.status}</p>
      {build.error && <p role="alert">{build.error}</p>}
      {build.status === 'completed' && <p>Build completed. Review the generated migration and source before use.</p>}
      {!!build.files?.length && <>
        <label>Generated file<select value={selectedPath || build.files[0].path} onChange={e => setSelectedPath(e.target.value)}>
          {build.files.map(file => <option key={file.path} value={file.path}>{file.path}</option>)}
        </select></label>
        <pre style={{ overflow: 'auto', maxHeight: '32rem' }}><code>{build.files.find(file => file.path === (selectedPath || build.files![0].path))?.content}</code></pre>
      </>}
    </div>}
    {error && <p role="alert">{error} {activeId && <button className="secondary" onClick={() => { setError(''); setPollAttempt(n => n + 1); }}>Retry status</button>}</p>}
  </section>;
}
