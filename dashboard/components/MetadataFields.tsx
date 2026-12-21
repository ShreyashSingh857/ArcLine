'use client';

import { useState } from 'react';
import { uid, type Contract, type Driver, type AbstractModule, type LabDocument, type Port, type FeatureType, type FeatureValue } from '../lib/composition';

type Item = Contract | Driver | AbstractModule;
const featureTypes: FeatureType[] = ['string', 'number', 'boolean', 'strings'];

function FeatureInput({ name, type, value, onChange }: {
  name: string; type: FeatureType; value: FeatureValue | undefined; onChange: (value: FeatureValue) => void;
}) {
  return <label>{name} · {type}
    {type === 'boolean' ? <input type="checkbox" checked={value === true} onChange={e => onChange(e.target.checked)} /> :
      <input type={type === 'number' ? 'number' : 'text'} value={Array.isArray(value) ? value.join(', ') : String(value ?? '')}
        placeholder={type === 'strings' ? 'Comma-separated values' : undefined} onChange={e => {
          const v = e.target.value;
          onChange(type === 'number' ? Number(v) : type === 'strings' ? (v ? v.split(',').map(s => s.trim()) : []) : v);
        }} />}
  </label>;
}

export function MetadataFields({ section, item, doc, onChange }: {
  section: 'contracts' | 'drivers' | 'modules'; item: Item; doc: LabDocument; onChange: (v: Item) => void;
}) {
  const [contractId, setContractId] = useState('');
  const [role, setRole] = useState<'provides' | 'requires'>('provides');
  const [featureName, setFeatureName] = useState('');
  const [featureType, setFeatureType] = useState<FeatureType>('string');
  const contract = doc.contracts.find(c => c.id === contractId);
  function addPort() {
    if (section !== 'modules' || !contract || !contract.bindings.length) return;
    const m = item as AbstractModule;
    const features = Object.fromEntries(Object.entries(contract.features).map(([k, t]) =>
      [k, t === 'string' ? '' : t === 'number' ? 0 : t === 'boolean' ? false : []]));
    const port: Port = { id: uid(), contractId: contract.id, version: contract.version, binding: contract.bindings[0], features };
    onChange({ ...m, [role]: [...m[role], port] });
  }
  return <div style={{ display: 'grid', gap: 12 }}>
    <label>Name<input value={item.name} onChange={e => onChange({ ...item, name: e.target.value })} /></label>
    {section === 'contracts' && (() => {
      const c = item as Contract;
      return <>
        <label>Contract version<input value={c.version} onChange={e => onChange({ ...c, version: e.target.value })} /></label>
        <label>Bindings (comma separated)<input value={c.bindings.join(', ')} onChange={e => onChange({ ...c, bindings: e.target.value.split(',').map(x => x.trim()) })} /></label>
        <label><span><input type="checkbox" checked={c.requiresDriver} onChange={e => onChange({ ...c, requiresDriver: e.target.checked })} /> Requires driver</span></label>
        <strong>Feature definitions</strong>
        {Object.entries(c.features).map(([key, type]) => <div key={key}>
          <span>{key} · {type} </span><button className="secondary" onClick={() => {
            const features = { ...c.features }; delete features[key]; onChange({ ...c, features });
          }}>Remove</button></div>)}
        <label>Feature name<input value={featureName} onChange={e => setFeatureName(e.target.value)} placeholder="transactions" /></label>
        <label>Feature type<select aria-label="Feature type" value={featureType} onChange={e => setFeatureType(e.target.value as FeatureType)}>
          {featureTypes.map(t => <option key={t}>{t}</option>)}</select></label>
        <button disabled={!/^[A-Za-z][A-Za-z0-9_.-]*$/.test(featureName) || Object.hasOwn(c.features, featureName)} onClick={() => {
          onChange({ ...c, features: { ...c.features, [featureName]: featureType } }); setFeatureName('');
        }}>Add feature</button>
        <p>Changes to a contract may require updating its module ports.</p>
      </>;
    })()}
    {section === 'drivers' && (() => {
      const d = item as Driver, c = doc.contracts.find(c => c.id === d.contractId);
      return <>
        <label>Contract<select aria-label="Driver contract" value={d.contractId} onChange={e => {
          const next = doc.contracts.find(v => v.id === e.target.value);
          if (next) onChange({ ...d, contractId: next.id, version: next.version, binding: next.bindings[0] ?? '' });
        }}><option value="">Choose contract</option>{doc.contracts.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label>Binding<select value={d.binding} onChange={e => onChange({ ...d, binding: e.target.value })}>
          <option value="">Choose binding</option>{c?.bindings.map(b => <option key={b} value={b}>{b}</option>)}</select></label>
        <label>Runtime<input value={d.runtime} onChange={e => onChange({ ...d, runtime: e.target.value })} /></label>
        <label>Data access layer (optional)<input value={d.dataAccess ?? ''} onChange={e => onChange({ ...d, dataAccess: e.target.value || undefined })} /></label>
      </>;
    })()}
    {section === 'modules' && (() => {
      const m = item as AbstractModule;
      return <>
        <label>Module type<input value={m.type} onChange={e => onChange({ ...m, type: e.target.value })} /></label>
        <label>Version<input value={m.version} onChange={e => onChange({ ...m, version: e.target.value })} /></label>
        <label>Runtime<input value={m.runtime} onChange={e => onChange({ ...m, runtime: e.target.value })} /></label>
        <label>Data access layer (optional)<input value={m.dataAccess ?? ''} onChange={e => onChange({ ...m, dataAccess: e.target.value || undefined })} /></label>
        {(['provides', 'requires'] as const).map(role => <div key={role}><strong>{role === 'provides' ? 'Provided ports' : 'Required ports'}</strong>
          {m[role].map(p => {
            const c = doc.contracts.find(c => c.id === p.contractId);
            const update = (next: Port) => onChange({ ...m, [role]: m[role].map(x => x.id === p.id ? next : x) });
            return <fieldset key={p.id} style={{ display: 'grid', gap: 8, margin: '8px 0', border: '1px solid #354052', borderRadius: 8 }}>
              <legend>{c?.name ?? 'Unregistered contract'}</legend>
              <details><summary>Technical port details</summary>
                <small>Port ID · {p.id}</small><br />
                <small>Contract ID · {p.contractId}</small>
              </details>
              <label>Binding<select value={p.binding} onChange={e => update({ ...p, binding: e.target.value })}>
                {c?.bindings.map(b => <option key={b}>{b}</option>)}</select></label>
              {Object.entries(c?.features ?? {}).map(([key, type]) => <FeatureInput key={key} name={key} type={type} value={p.features[key]}
                onChange={value => update({ ...p, features: { ...p.features, [key]: value } })} />)}
              <button className="secondary" onClick={() => onChange({ ...m, [role]: m[role].filter(x => x.id !== p.id) })}>Remove port</button>
            </fieldset>;
          })}</div>)}
        <label>Contract<select aria-label="Port contract" value={contractId} onChange={e => setContractId(e.target.value)}><option value="">Choose contract</option>
          {doc.contracts.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label>Port role<select aria-label="Port role" value={role} onChange={e => setRole(e.target.value as typeof role)}>
          <option value="provides">Provides</option><option value="requires">Requires</option></select></label>
        <button disabled={!contract?.bindings.length} onClick={addPort}>Add port</button>
        <p>Set each port's binding and feature values above. Advanced JSON is also available.</p>
      </>;
    })()}
  </div>;
}
