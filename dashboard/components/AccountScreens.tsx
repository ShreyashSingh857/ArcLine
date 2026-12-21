'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { fetchAvatar, request, uploadAvatar, type Profile, type Project } from '../lib/api';
import styles from './AccountScreens.module.css';

export function Brand() {
  return <span className={styles.brand}><span aria-hidden="true" className={styles.mark}>◈</span> ArcLine</span>;
}

export function Avatar({ profile, token, size = 'small' }: { profile: Profile | null; token: string; size?: 'small' | 'large' }) {
  const [url, setUrl] = useState('');
  const stamp = profile?.avatarUpdatedAt;
  useEffect(() => {
    setUrl('');
    if (!stamp) return;
    const controller = new AbortController();
    let objectUrl = '';
    void fetchAvatar(token, controller.signal).then(blob => {
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(blob); setUrl(objectUrl);
    }).catch(() => {});
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [token, stamp]);
  const initials = (profile?.displayName || profile?.email || '?').trim().slice(0, 2).toUpperCase();
  return <span className={styles.avatar + (size === 'large' ? ' ' + styles.large : '')} aria-hidden="true">
    {url ? <img src={url} alt="" /> : initials}
  </span>;
}

export function AuthScreen({ register, setRegister, email, setEmail, password, setPassword, busy, error, onSubmit }: {
  register: boolean; setRegister: (v: boolean) => void; email: string; setEmail: (v: string) => void;
  password: string; setPassword: (v: string) => void; busy: boolean; error: string; onSubmit: (e: FormEvent<HTMLFormElement>) => void;
}) {
  return <main className={styles.authPage}>
    <div className={styles.authBrand}><Brand /><span>Visual development workspace</span></div>
    <div className={styles.authLayout}>
      <section className={styles.hero}>
        <span className={styles.eyebrow}>ArcLine workspace</span>
        <h1>Build your architecture visually.</h1>
        <p>Compose modules, design your data and review generated applications in one workspace.</p>
        <div className={styles.illustration} aria-hidden="true">
          <div className={styles.heroNode}><i>▦</i><span>Data model<small>Entities & fields</small></span></div>
          <div className={styles.heroLine} />
          <div className={styles.heroNode}><i>◇</i><span>Blueprint<small>Connected modules</small></span></div>
          <div className={styles.heroLine} />
          <div className={styles.heroNode}><i>▣</i><span>Build<small>Generated source</small></span></div>
        </div>
      </section>
      <section className={styles.authCard}>
        <span className={styles.eyebrow}>Account access</span>
        <h2>{register ? 'Create your account' : 'Welcome back'}</h2>
        <p>{register ? 'Set up your ArcLine workspace.' : 'Sign in to continue to your projects.'}</p>
        {error && <p role="alert" className="error">{error}</p>}
        <form onSubmit={onSubmit}>
          <label>Email address<input name="email" type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
          <label>Password<input name="password" type="password" required minLength={12} maxLength={128}
            autoComplete={register ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} /></label>
          {register && <small>Use at least 12 characters.</small>}
          <button disabled={busy}>{busy ? 'Please wait…' : register ? 'Register' : 'Sign in'}</button>
        </form>
        {process.env.NEXT_PUBLIC_ENABLE_DEMO_CREDENTIALS === 'true' && <div className={styles.demo}>
          <button type="button" className="secondary" onClick={() => { setEmail('demo@arcline.example'); setPassword('ArcLineDemo2026!'); }}>Fill demo credentials</button>
          <small>Shared testing account. Register once before signing in. Avoid private data.</small>
        </div>}
        <div className={styles.switch}> {register ? 'Already registered?' : 'New to ArcLine?'}{' '}
          <button onClick={() => setRegister(!register)}>{register ? 'Sign in' : 'Create an account'}</button></div>
      </section>
    </div>
  </main>;
}

export function WorkspaceHeader({ profile, token, onProfile, onHome, onHub, onLogout }: {
  profile: Profile | null; token: string; onProfile: () => void; onHome: () => void; onHub: () => void; onLogout: () => void;
}) {
  return <div className={styles.topbar}>
    <button className={styles.brandButton} onClick={onHome}><Brand /></button>
    <nav aria-label="Workspace navigation"><button onClick={onHome}>Projects</button><button onClick={onHub}>ModuleHub</button></nav>
    <div className={styles.accountNav}><button className={styles.profileButton} onClick={onProfile}>
      <Avatar profile={profile} token={token} /><span>{profile?.displayName || 'Profile'}</span></button>
      <button className={styles.logout} onClick={onLogout}>Log out</button></div>
  </div>;
}

export function ProjectHome({ projects, onOpen, onSave, onDelete }: {
  projects: Project[]; onOpen: (p: Project) => void; onSave: (data: { name: string; description: string }, id?: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Project | 'new' | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  function open(item: Project | 'new') {
    setEditing(item); setName(item === 'new' ? '' : item.name); setDescription(item === 'new' ? '' : item.description); setError('');
  }
  async function save(e: FormEvent) {
    e.preventDefault(); if (!editing || !name.trim()) return;
    setBusy(true); setError('');
    try { await onSave({ name: name.trim(), description: description.trim() }, editing === 'new' ? undefined : editing.id); setEditing(null); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const visible = projects.filter(p => (p.name + ' ' + p.description).toLowerCase().includes(search.toLowerCase()));
  return <section className={styles.home}>
    <div className={styles.pageHeading}><div><span className={styles.eyebrow}>Workspace</span><h1>Projects</h1>
      <p>Open a workspace or start a new application.</p></div><button onClick={() => open('new')}>＋ New project</button></div>
    <div className={styles.listBar}><strong>All projects <small>{projects.length}</small></strong>
      <input aria-label="Search projects" placeholder="Search projects" value={search} onChange={e => setSearch(e.target.value)} /></div>
    {visible.length ? <div className={styles.projectGrid}>{visible.map(p => <article className={styles.projectCard} key={p.id}>
      <div className={styles.projectArt} aria-hidden="true"><span>◇</span></div>
      <div className={styles.projectBody}><h2>{p.name}</h2><p>{p.description || 'No description added.'}</p>
        <small>Updated {new Date(p.updatedAt).toLocaleDateString()}</small>
        <div className={styles.cardActions}><button onClick={() => onOpen(p)}>Open blueprint</button>
          <button className="secondary" onClick={() => open(p)}>Edit</button>
          <button className="secondary" onClick={() => { if (confirm('Delete this project?')) void onDelete(p.id).catch(e => setError((e as Error).message)); }}>Delete</button></div>
      </div></article>)}</div> :
      <div className={styles.empty}><span>◇</span><h2>{search ? 'No matching projects' : 'Your workspace is ready'}</h2>
        <p>{search ? 'Try a different search.' : 'Create a project to start designing your application.'}</p>
        {!search && <button onClick={() => open('new')}>Create project</button>}</div>}
    {error && !editing && <p role="alert" className="error">{error}</p>}
    {editing && <div className={styles.backdrop} onMouseDown={e => { if (e.target === e.currentTarget) setEditing(null); }}>
      <form className={styles.dialog} role="dialog" aria-modal="true" aria-label={editing === 'new' ? 'New project' : 'Edit project'}
        onKeyDown={e => { if (e.key === 'Escape') setEditing(null); }} onSubmit={save}>
        <h2>{editing === 'new' ? 'New project' : 'Edit project'}</h2>
        <label>Project name<input autoFocus required maxLength={120} value={name} onChange={e => setName(e.target.value)} /></label>
        <label>Description<textarea maxLength={1000} value={description} onChange={e => setDescription(e.target.value)} /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <div className={styles.cardActions}><button type="button" className="secondary" onClick={() => setEditing(null)}>Cancel</button>
          <button disabled={busy}>Save project</button></div>
      </form></div>}
  </section>;
}

export function ProfileScreen({ profile, token, onUpdate }: { profile: Profile; token: string; onUpdate: (p: Profile) => void }) {
  const [name, setName] = useState(profile.displayName ?? '');
  const [bio, setBio] = useState(profile.bio);
  const [file, setFile] = useState<File | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!file) { setPreview(''); return; }
    const url = URL.createObjectURL(file); setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  async function run(action: () => Promise<Profile>, success: string) {
    setBusy(true); setMessage(''); setFailed(false);
    try { onUpdate(await action()); setMessage(success); }
    catch (e) { setFailed(true); setMessage((e as Error).message); } finally { setBusy(false); }
  }
  return <section className={styles.home}>
    <div className={styles.pageHeading}><div><span className={styles.eyebrow}>Account</span><h1>Profile settings</h1>
      <p>Manage your identity in ArcLine.</p></div></div>
    {message && <p role="status" className={failed ? 'error' : styles.notice}>{message}</p>}
    <div className={styles.profileGrid}>
      <section className={styles.settingsCard}><h2>Profile details</h2>
        <form onSubmit={e => { e.preventDefault(); void run(() => request<Profile>('/profile', { method: 'PATCH', token, body: { displayName: name, bio } }), 'Profile saved.'); }}>
          <label>Display name<input maxLength={80} value={name} onChange={e => setName(e.target.value)} placeholder="Your name" /></label>
          <label>Email address<input value={profile.email} readOnly /></label>
          <label>Bio<textarea maxLength={300} value={bio} onChange={e => setBio(e.target.value)} placeholder="A short introduction" /></label>
          <button disabled={busy}>Save details</button>
        </form></section>
      <section className={styles.settingsCard}><h2>Profile picture</h2>
        {preview ? <span className={styles.avatar + ' ' + styles.large}><img src={preview} alt="Selected avatar preview" /></span> :
          <Avatar profile={profile} token={token} size="large" />}
        <label>Choose image<input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" onChange={e => {
          const selected = e.target.files?.[0] ?? null;
          if (selected && (selected.size > 2 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(selected.type))) {
            setFile(null); setFailed(true); setMessage('Choose a JPEG, PNG or WebP image up to 2 MB.'); e.target.value = ''; return;
          }
          setFile(selected);
        }} /></label>
        <small>JPEG, PNG or WebP, up to 2 MB. Images are cropped to a square.</small>
        <div className={styles.cardActions}><button disabled={!file || busy} onClick={() => {
          if (file) void run(async () => {
            const updated = await uploadAvatar(token, file);
            setFile(null); if (fileInput.current) fileInput.current.value = '';
            return updated;
          }, 'Profile picture updated.');
        }}>Upload picture</button>
          {profile.avatarUpdatedAt && <button className="secondary" disabled={busy} onClick={() =>
            void run(() => request<Profile>('/profile/avatar', { method: 'DELETE', token }), 'Profile picture removed.')}>Remove</button>}</div>
      </section>
    </div>
  </section>;
}
