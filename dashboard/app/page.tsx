'use client';
import { useEffect, useState } from 'react';
import { request, type Session, type Project, type User } from '../lib/api';
import { BlueprintEditor } from '../components/BlueprintEditor';
import { DataDesigner } from '../components/DataDesigner';
import { ModuleHub } from '../components/modulehub/ModuleHub';

export default function Dashboard() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selected, setSelected] = useState<Project | null>(null);
  const [error, setError] = useState('');
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showHub, setShowHub] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  useEffect(() => {
    request<Session>('/auth/refresh', { method: 'POST' }).then(setSession).catch(() => {}).finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    if (session) request<Project[]>('/projects', { token: session.accessToken }).then(setProjects).catch(e => setError(e.message));
  }, [session]);
  async function login(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setBusy(true);
    const data = new FormData(event.currentTarget);
    try {
      const credentials = { email: data.get('email'), password: data.get('password') };
      if (register) await request<User>('/auth/register', { method: 'POST', body: credentials });
      setSession(await request<Session>('/auth/login', { method: 'POST', body: credentials }));
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function logout() {
    try { await request('/auth/logout', { method: 'POST' }); setSession(null); setSelected(null); setShowHub(false); setProjects([]); setError(''); setPassword(''); }
    catch (e) { setError((e as Error).message); }
  }
  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!session) return;
    const form = event.currentTarget; const data = new FormData(form); setError('');
    try {
      const project = await request<Project>('/projects', { method: 'POST', token: session.accessToken, body: { name: data.get('name'), description: data.get('description') } });
      setProjects(old => [project, ...old]); form.reset();
    } catch (e) { setError((e as Error).message); }
  }
  async function remove(id: string) {
    if (!session || !confirm('Delete this project?')) return;
    try { await request('/projects/' + id, { method: 'DELETE', token: session.accessToken }); setProjects(old => old.filter(p => p.id !== id)); }
    catch (e) { setError((e as Error).message); }
  }
  if (loading) return <main>Loading ArcLine…</main>;
  return <main>
    <header><strong>◈ ArcLine</strong><span>{session?.user.email}</span>{session && <><button className="secondary" onClick={() => { setSelected(null); setShowHub(true); }}>ModuleHub</button><button onClick={logout}>Log out</button></>}</header>
    {error && <p role="alert" className="error">{error}</p>}
    {!session ? <section className="panel auth">
      <p className="eyebrow">Developer workspace</p><h1>{register ? 'Create an account' : 'Sign in'}</h1>
      <form onSubmit={login}><label>Email<input name="email" type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
      <label>Password<input name="password" type="password" required minLength={12} maxLength={128} autoComplete={register ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} /></label>
      <button disabled={busy}>{register ? 'Register' : 'Sign in'}</button></form>
      {process.env.NEXT_PUBLIC_ENABLE_DEMO_CREDENTIALS === 'true' && <div>
        <button type="button" className="secondary" onClick={() => { setEmail('demo@arcline.example'); setPassword('ArcLineDemo2026!'); setError(''); }}>Fill demo credentials</button>
        <p className="muted">Shared testing account. Register it once before signing in. Do not store private data here.</p>
      </div>}
      <button className="secondary" onClick={() => { setRegister(!register); setError(''); }}>{register ? 'Already registered? Sign in' : 'Create an account'}</button>
    </section> : showHub ? <ModuleHub token={session.accessToken} onBack={() => setShowHub(false)} /> : selected ? <>
      <button className="secondary" onClick={() => setSelected(null)}>← Projects</button>
      <h1>{selected.name}</h1><BlueprintEditor projectId={selected.id} token={session.accessToken} />
      <DataDesigner key={selected.id} projectId={selected.id} token={session.accessToken} />
    </> : <>
      <p className="eyebrow">Workspace</p><h1>Projects</h1>
      <section className="panel"><h2>New project</h2><form onSubmit={create}>
        <label>Name<input name="name" required maxLength={120} /></label>
        <label>Description<input name="description" maxLength={1000} /></label><button>Create project</button>
      </form></section>
      <section><h2>Your projects</h2>{projects.length === 0 && <p>No projects yet.</p>}
      <div className="grid">{projects.map(p => <article className="panel" key={p.id}>
        <h3>{p.name}</h3><p>{p.description}</p><p className="muted">Updated {new Date(p.updatedAt).toLocaleDateString()}</p>
        <button onClick={() => setSelected(p)}>Open blueprint</button> <button className="secondary" onClick={() => remove(p.id)}>Delete</button>
        <button className="secondary" onClick={async () => {
          const name = prompt('Project name', p.name); if (!name?.trim()) return;
          try { const updated = await request<Project>('/projects/' + p.id, { method: 'PATCH', token: session.accessToken, body: { name } }); setProjects(old => old.map(item => item.id === p.id ? updated : item)); }
          catch (e) { setError((e as Error).message); }
        }}>Rename</button>
      </article>)}</div></section>
    </>}
  </main>;
}
