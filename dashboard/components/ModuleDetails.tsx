import { moduleOrigin, moduleOrigins, type CatalogModule } from '../lib/catalog';
import type { Port } from '../lib/composition';
import styles from './ModuleDetails.module.css';

export function PortList({ label, ports }: { label: string; ports: Port[] }) {
  return <div className={styles.group}>
    <h3>{label}</h3>
    {ports.length === 0 ? <p>None</p> : <ul>{ports.map(port => <li key={port.id}>
      <strong>{port.id}</strong>
      <span><code>{port.contractId}</code> v{port.version}</span>
      <span>Binding <code>{port.binding}</code></span>
      {Object.keys(port.features).length > 0 && <dl>{Object.entries(port.features).map(([name, value]) => <div key={name}>
        <dt>{name}</dt><dd>{Array.isArray(value) ? value.join(', ') : String(value)}</dd>
      </div>)}</dl>}
    </li>)}</ul>}
  </div>;
}

export function ModuleDetails({ module, viewerId }: { module: CatalogModule; viewerId: string }) {
  const origin = moduleOrigin(module);
  const manifest = module.manifest;
  return <div className={styles.details}>
    <dl className={styles.facts}>
      <div><dt>Source</dt><dd>{moduleOrigins[origin]}</dd></div>
      <div><dt>Module version</dt><dd>{module.version}</dd></div>
      {module.visibility && <div><dt>Visibility</dt><dd>{module.visibility === 'public' ? 'Public' : 'Private'}</dd></div>}
      {(origin === 'upload' || origin === 'legacy') && module.ownerId && <div><dt>Publisher</dt>
        <dd>{module.ownerId === viewerId ? 'You' : <>ModuleHub account <code>{module.ownerId}</code></>}</dd></div>}
      {manifest && <>
        <div><dt>Module ID</dt><dd><code>{manifest.id}</code></dd></div>
        <div><dt>Declared type</dt><dd><code>{manifest.type}</code></dd></div>
        <div><dt>Kind</dt><dd>{manifest.kind ?? 'module'}</dd></div>
        <div><dt>Runtime</dt><dd>{manifest.runtime}</dd></div>
      </>}
    </dl>
    {origin === 'upload' && manifest ? <>
      <p>Each port declares a contract and version. The binding describes how the port is accessed.</p>
      <PortList label="Provides to other modules" ports={manifest.provides} />
      <PortList label="Requires from other modules" ports={manifest.requires} />
    </> : <p>{origin === 'legacy'
      ? 'This listing has no validated manifest. Upload a ZIP with a manifest to use it in a build.'
      : 'For designing a Blueprint. This entry has no executable package in ModuleHub.'}</p>}
  </div>;
}
