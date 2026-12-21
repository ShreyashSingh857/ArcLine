'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { request, type Session, type Project, type User, type Profile } from '../lib/api';
import { useRouter } from 'next/navigation';
import { ModuleHub } from './modulehub/ModuleHub';
import { ProjectWorkspace } from './ProjectWorkspace';
import { AuthScreen, WorkspaceHeader, ProjectHome, ProfileScreen } from './AccountScreens';

export default function Dashboard({ moduleHub = false }: { moduleHub?: boolean }) {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selected, setSelected] = useState<Project | null>(null);
  const [error, setError] = useState('');
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [screen, setScreen] = useState<'home' | 'profile'>('home');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  useEffect(() => {
    request<Session>('/auth/refresh', { method: 'POST' }).then(setSession).catch(() => {}).finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    if (!session) return;
    let active = true;
    request<Project[]>('/projects', { token: session.accessToken }).then(p => { if (active) setProjects(p); }).catch(e => { if (active) setError(e.message); });
    request<Profile>('/profile', { token: session.accessToken }).then(p => { if (active) setProfile(p); }).catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [session]);
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setBusy(true);
    try {
      const credentials = { email, password };
      if (register) await request<User>('/auth/register', { method: 'POST', body: credentials });
      setSession(await request<Session>('/auth/login', { method: 'POST', body: credentials }));
      setPassword(''); setScreen('home');
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function logout() {
    try {
      await request('/auth/logout', { method: 'POST' });
      setSession(null); setProfile(null); setSelected(null); setScreen('home'); setProjects([]); setError(''); setPassword('');
    } catch (e) { setError((e as Error).message); }
  }
  async function saveProject(data: { name: string; description: string }, id?: string) {
    if (!session) throw new Error('Sign in first.');
    const project = await request<Project>(id ? '/projects/' + id : '/projects', {
      method: id ? 'PATCH' : 'POST', token: session.accessToken, body: data,
    });
    setProjects(old => id ? old.map(p => p.id === id ? project : p) : [project, ...old]);
  }
  async function removeProject(id: string) {
    if (!session) return;
    await request('/projects/' + id, { method: 'DELETE', token: session.accessToken });
    setProjects(old => old.filter(p => p.id !== id));
  }
  if (loading) return <main>Loading ArcLine…</main>;
  if (!session) return <AuthScreen register={register} setRegister={v => { setRegister(v); setError(''); }}
    email={email} setEmail={setEmail} password={password} setPassword={setPassword} busy={busy} error={error} onSubmit={login} />;
  if (selected) return <ProjectWorkspace key={selected.id} project={selected} token={session.accessToken} viewerId={session.user.id} onBack={() => setSelected(null)} />;
  return <main>
    <WorkspaceHeader profile={profile} token={session.accessToken} onProfile={() => setScreen('profile')}
      onHome={() => moduleHub ? router.push('/') : setScreen('home')} onHub={() => router.push('/modulehub')} onLogout={() => void logout()} />
    {error && <p role="alert" className="error">{error} <button className="secondary" onClick={() => setError('')}>Dismiss</button></p>}
    {moduleHub ? <ModuleHub token={session.accessToken} viewerId={session.user.id} onBack={() => router.push('/')} /> :
      screen === 'profile' ? (profile ? <ProfileScreen profile={profile} token={session.accessToken} onUpdate={setProfile} /> :
        <section><p>Profile could not be loaded.</p><button onClick={() => {
          request<Profile>('/profile', { token: session.accessToken }).then(setProfile).catch(e => setError(e.message));
        }}>Retry</button></section>) :
      <ProjectHome projects={projects} onOpen={setSelected} onSave={saveProject} onDelete={removeProject} />}
  </main>;
}
