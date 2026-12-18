'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { filterModules, hubRequest, type HubModule, type Thread } from '../../lib/modulehub-api';
import styles from './ModuleHub.module.css';

export function ModuleHub({ token, onBack }: { token: string; onBack: () => void }) {
  const [modules, setModules] = useState<HubModule[]>([]);
  const [selected, setSelected] = useState<HubModule | null>(null);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [query, setQuery] = useState('');
  const [visibility, setVisibility] = useState('');
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    hubRequest<HubModule[]>(token, '/modules').then(items => { if (active) setModules(items); })
      .catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  useEffect(() => {
    let active = true;
    if (!selected) { setThreads([]); return; }
    hubRequest<Thread[]>(token, '/modules/' + selected.id + '/threads')
      .then(items => { if (active) setThreads(items); }).catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [selected, token]);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    const form = new FormData(event.currentTarget);
    try {
      const item = await hubRequest<HubModule>(token, '/modules', { method: 'POST', body: form });
      setModules(old => [item, ...old]); setUploading(false); setNotice('Module uploaded.');
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  async function discuss(event: FormEvent<HTMLFormElement>, threadId?: string) {
    event.preventDefault();
    if (!selected) return;
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    setBusy(true); setError('');
    try {
      const path = '/modules/' + selected.id + '/threads' + (threadId ? '/' + threadId + '/replies' : '');
      await hubRequest(token, path, { method: 'POST', body: JSON.stringify(data) });
      setThreads(await hubRequest<Thread[]>(token, '/modules/' + selected.id + '/threads'));
      form.reset();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  const visible = filterModules(modules, query, visibility);
  return <section className={styles.hub}>
    <div className={styles.nav}><button onClick={onBack}>← Workspace</button>
      <button onClick={() => { setSelected(null); setUploading(!uploading); setError(''); setNotice(''); }}>
        {uploading ? 'Browse modules' : '+ Upload module'}
      </button></div>
    <div className={styles.hero}><div><p className={styles.kicker}>ARCLINE / REGISTRY</p>
      <h1>ModuleHub</h1><p>Discover reusable modules and share your own with the community.</p></div>
      <span className={styles.heroMark}>◈</span></div>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {uploading ? <form className={styles.panel} onSubmit={upload}>
      <h2>Upload a module</h2>
      <label>Name<input name="name" required maxLength={120} /></label>
      <label>Description<textarea name="description" required maxLength={2000} /></label>
      <label>Version<input name="version" required defaultValue="1.0.0" maxLength={40} /></label>
      <label>Visibility<select name="visibility" defaultValue="PUBLIC">
        <option value="PUBLIC">Public — all signed-in users</option>
        <option value="PRIVATE">Private — only you</option>
      </select></label>
      <p className={styles.muted}>Public uploads are discoverable by signed-in users. Private uploads remain visible only to you.</p>
      <label>Module ZIP<input type="file" name="file" accept=".zip,application/zip" required /></label>
      <button disabled={busy}>Upload module</button>
    </form> : selected ? <div className={styles.panel}>
      <button onClick={() => { setSelected(null); setError(''); }}>← Catalog</button>
      <h2>{selected.name}</h2><p>{selected.description}</p>
      <p>{selected.version} · {selected.visibility}{selected.isDemo ? ' · Demo metadata' : ''}</p>
      {!selected.isDemo && <button onClick={async () => {
        try {
          const response = await fetch('/hub-api/modules/' + selected.id + '/source', { headers: { Authorization: 'Bearer ' + token } });
          if (!response.ok) throw new Error('Source download failed.');
          const url = URL.createObjectURL(await response.blob());
          const a = document.createElement('a'); a.href = url; a.download = selected.name + '.zip'; a.click();
          URL.revokeObjectURL(url);
        } catch (e) { setError((e as Error).message); }
      }}>Download source</button>}
      <h3>Discussion</h3>
      {threads.length === 0 && <p className={styles.muted}>No discussions yet.</p>}
      {threads.map(thread => <article className={styles.thread} key={thread.id}>
        <h4>{thread.title}</h4><p>{thread.body}</p>
        {thread.replies.map(reply => <p className={styles.reply} key={reply.id}>{reply.body}</p>)}
        <form onSubmit={event => discuss(event, thread.id)}>
          <label>Reply<input name="body" required maxLength={2000} /></label><button disabled={busy}>Post reply</button>
        </form>
      </article>)}
      <form onSubmit={event => discuss(event)}>
        <h3>Start a discussion</h3><label>Title<input name="title" required maxLength={120} /></label>
        <label>Message<textarea name="body" required maxLength={4000} /></label><button disabled={busy}>Post thread</button>
      </form>
    </div> : <>
      <div className={styles.filters}>
        <label>Search modules<input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by name or description" /></label>
        <label>Visibility<select value={visibility} onChange={e => setVisibility(e.target.value)}>
          <option value="">All visible</option><option value="PUBLIC">Public</option><option value="PRIVATE">Private</option>
        </select></label>
      </div>
      <h2>Module catalog</h2><p className={styles.muted}>{loading ? 'Loading…' : visible.length + ' modules'}</p>
      {!loading && visible.length === 0 && <p>No matching modules.</p>}
      <div className={styles.cards}>{visible.map(item => <article key={item.id} className={styles.card}>
        <div className={styles.art}>◈</div>
        <div className={styles.cardBody}><div className={styles.badges}><span>{item.visibility}</span>{item.isDemo && <span>DEMO</span>}</div>
          <h3>{item.name}</h3><p>{item.description}</p><p className={styles.muted}>Version {item.version}</p>
          <button onClick={() => { setSelected(item); setError(''); setNotice(''); }}>View module →</button>
        </div>
      </article>)}</div>
    </>}
  </section>;
}
