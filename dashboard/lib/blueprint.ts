import type { Blueprint, BlueprintEdge, BlueprintNode } from './api.ts';

export function validateBlueprint(nodes: BlueprintNode[], edges: BlueprintEdge[]): string[] {
  const ids = new Set(nodes.map(node => node.id));
  const errors: string[] = [];
  if (ids.size !== nodes.length) errors.push('Node identifiers must be unique.');
  for (const edge of edges) {
    if (!ids.has(edge.source) || !ids.has(edge.target)) errors.push('A connection refers to a missing module.');
    if (edge.source === edge.target) errors.push('A module cannot connect to itself.');
  }
  return errors;
}

export function removeNode(document: Blueprint, id: string): Blueprint {
  return { ...document, nodes: document.nodes.filter(node => node.id !== id), edges: document.edges.filter(edge => edge.source !== id && edge.target !== id) };
}
