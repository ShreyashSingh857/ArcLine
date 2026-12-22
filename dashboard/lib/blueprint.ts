import type { Blueprint, BlueprintEdge, BlueprintNode } from './api.ts';

export function validateBlueprint(nodes: BlueprintNode[], edges: BlueprintEdge[]): string[] {
  const ids = new Set(nodes.map(node => node.id));
  const errors: string[] = [];
  const occupied = new Set<string>();
  const pending = new Set<string>();
  if (ids.size !== nodes.length) errors.push('Node identifiers must be unique.');
  for (const edge of edges) {
    if (!ids.has(edge.source) || !ids.has(edge.target)) errors.push('A connection refers to a missing module.');
    if (edge.source === edge.target) errors.push('A module cannot connect to itself.');
    if (!!edge.sourcePort !== !!edge.targetPort) errors.push('Choose both a provided port and a required port.');
    const key = edge.targetPort ? JSON.stringify([edge.target, edge.targetPort]) : JSON.stringify([edge.source, edge.target]);
    const used = edge.targetPort ? occupied : pending;
    if (used.has(key)) errors.push(edge.targetPort ? 'A required port accepts only one connection.' : 'Choose ports for the existing connection first.');
    used.add(key);
  }
  return errors;
}

export function removeNode(document: Blueprint, id: string): Blueprint {
  return { ...document, nodes: document.nodes.filter(node => node.id !== id), edges: document.edges.filter(edge => edge.source !== id && edge.target !== id) };
}

export function findOpenPosition(origin: { x: number; y: number }, nodes: { position: { x: number; y: number } }[]) {
  const overlaps = (point: { x: number; y: number }) => nodes.some(n =>
    Math.abs(n.position.x - point.x) < 220 && Math.abs(n.position.y - point.y) < 100);
  if (!overlaps(origin)) return origin;
  // Search around the requested location so repeated inserts remain visible.
  for (let ring = 1; ring <= nodes.length + 1; ring++) {
    for (let y = -ring; y <= ring; y++) for (let x = -ring; x <= ring; x++) {
      if (Math.abs(x) !== ring && Math.abs(y) !== ring) continue;
      const point = { x: origin.x + x * 230, y: origin.y + y * 110 };
      if (!overlaps(point)) return point;
    }
  }
  return { x: origin.x, y: origin.y + (nodes.length + 1) * 110 };
}
