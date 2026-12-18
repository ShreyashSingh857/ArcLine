import { BadRequestException } from '@nestjs/common';

type RecordValue = Record<string, unknown>;
const record = (v: unknown): v is RecordValue => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 200;

// Validate graph integrity independently of the future module compatibility validator.
export function validateGraph(nodes: unknown[], edges: unknown[]) {
  if (nodes.length > 1000 || edges.length > 5000) throw new BadRequestException('Blueprint exceeds size limits');
  const ids = new Set<string>();
  for (const node of nodes) {
    if (!record(node) || !text(node.id) || ids.has(node.id) || !text(node.moduleVersionId) ||
        !record(node.position) || typeof node.position.x !== 'number' || !Number.isFinite(node.position.x) ||
        typeof node.position.y !== 'number' || !Number.isFinite(node.position.y) || !record(node.config)) {
      throw new BadRequestException('Invalid or duplicate blueprint node');
    }
    ids.add(node.id);
  }
  const edgeIds = new Set<string>();
  const connections = new Set<string>();
  for (const edge of edges) {
    if (!record(edge) || !text(edge.id) || edgeIds.has(edge.id) || !text(edge.source) ||
        !text(edge.target) || !ids.has(edge.source) || !ids.has(edge.target)) {
      throw new BadRequestException('Invalid or duplicate blueprint edge');
    }
    // Match the editor's connection rules at the authoritative API boundary.
    const connection = JSON.stringify([edge.source, edge.target]);
    if (edge.source === edge.target || connections.has(connection)) {
      throw new BadRequestException('Self connections and duplicate connections are not allowed');
    }
    connections.add(connection);
    edgeIds.add(edge.id);
  }
}
