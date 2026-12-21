'use client';

import { useMemo } from 'react';
import { Background, BackgroundVariant, Controls, Handle, Position, ReactFlow, type Edge, type Node, type NodeProps } from '@xyflow/react';
import type { DataModel, ModelEntity } from '../lib/data-model';
import styles from './DataModelDiagram.module.css';

type EntityNode = Node<{ entity: ModelEntity }, 'entity'>;
function EntityCard({ data }: NodeProps<EntityNode>) {
  return <div className={styles.card}>
    <Handle type="target" position={Position.Left} />
    <div className={styles.cardTitle}><span className={styles.tableIcon}>▦</span>{data.entity.name || 'Unnamed entity'}</div>
    <div className={styles.cardFields}>
      {data.entity.fields.slice(0, 5).map(field => <div key={field.id}>
        <span>{field.unique ? '◆ ' : ''}{field.name}</span><small>{field.type}</small>
      </div>)}
      {!data.entity.fields.length && <small>No fields yet</small>}
      {data.entity.fields.length > 5 && <small>+ {data.entity.fields.length - 5} more fields</small>}
    </div>
    <Handle type="source" position={Position.Right} />
  </div>;
}
const nodeTypes = { entity: EntityCard };

export function DataModelDiagram({ model, onSelect }: { model: DataModel; onSelect: (id: string) => void }) {
  const nodes = useMemo<EntityNode[]>(() => {
    const columns = Math.max(1, Math.ceil(Math.sqrt(model.entities.length)));
    return model.entities.map((entity, i) => ({
      id: entity.id, type: 'entity', data: { entity },
      position: { x: (i % columns) * 310, y: Math.floor(i / columns) * 280 },
    }));
  }, [model.entities]);
  const edges = useMemo<Edge[]>(() => model.relationships.map(r => ({
    id: r.id, source: r.sourceEntityId, target: r.targetEntityId,
    type: 'smoothstep', style: { stroke: '#8d83dd', strokeWidth: 2 },
  })), [model.relationships]);
  return <div className={styles.canvas} aria-label="Schema relationship diagram">
    <div className={styles.legend}><span>●</span> Schema map <small>· Select an entity to edit</small></div>
    <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView fitViewOptions={{ padding: .2, maxZoom: 1 }}
      nodesDraggable={false} nodesConnectable={false} onNodeClick={(_, node) => onSelect(node.id)}
      minZoom={.15} maxZoom={1.5} deleteKeyCode={null} proOptions={{ hideAttribution: true }}>
      <Background variant={BackgroundVariant.Dots} color="#39445c" gap={20} size={1.2} />
      <Controls showInteractive={false} />
    </ReactFlow>
  </div>;
}
