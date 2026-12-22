import { BadRequestException, InternalServerErrorException } from '@nestjs/common';

type RecordValue = Record<string, unknown>;
export type BlueprintGraphNode = { id: string; moduleVersionId: string; position: { x: number; y: number }; config: RecordValue };
export type BlueprintGraphEdge = { id: string; source: string; target: string; sourcePort?: string; targetPort?: string };
const record = (v: unknown): v is RecordValue => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 200;
const portId = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,99}$/.test(v);

export const BLUEPRINT_SCHEMA_VERSION = 1;

// Documents written before versioning have the same graph representation as v1.
// Never interpret a newer format as v1 or overwrite it on save.
export function readBlueprint(value: unknown): { schemaVersion: 1; name?: string; nodes: BlueprintGraphNode[]; edges: BlueprintGraphEdge[] } {
  if (!record(value) || (value.schemaVersion !== undefined && value.schemaVersion !== 1) ||
      !Array.isArray(value.nodes) || !Array.isArray(value.edges)) {
    throw new InternalServerErrorException('Unsupported or invalid stored Blueprint');
  }
  return { schemaVersion: 1, ...(typeof value.name === "string" ? { name: value.name } : {}), nodes: value.nodes, edges: value.edges };
}

export function writeBlueprint(nodes: unknown[], edges: unknown[], name?: string) {
  if (name !== undefined && (!name.trim() || name.length > 100)) throw new BadRequestException('Enter a blueprint name of 1–100 characters');
  validateGraph(nodes, edges);
  return { schemaVersion: BLUEPRINT_SCHEMA_VERSION, ...(name ? { name: name.trim() } : {}), nodes, edges };
}

// Validate structural integrity separately from registry and contract checks.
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
  const requiredPorts = new Set<string>();
  for (const edge of edges) {
    if (!record(edge) || !text(edge.id) || edgeIds.has(edge.id) || !text(edge.source) ||
        !text(edge.target) || !ids.has(edge.source) || !ids.has(edge.target)) {
      throw new BadRequestException('Invalid or duplicate blueprint edge');
    }
    const bound = edge.sourcePort !== undefined || edge.targetPort !== undefined;
    if (bound && (!portId(edge.sourcePort) || !portId(edge.targetPort))) {
      throw new BadRequestException('Choose both a provided port and a required port.');
    }
    const connection = JSON.stringify([edge.source, edge.target, edge.sourcePort, edge.targetPort]);
    if (edge.source === edge.target || connections.has(connection)) {
      throw new BadRequestException('Self connections and duplicate connections are not allowed');
    }
    if (bound) {
      const required = JSON.stringify([edge.target, edge.targetPort]);
      if (requiredPorts.has(required)) throw new BadRequestException('A required port accepts only one connection.');
      requiredPorts.add(required);
    }
    connections.add(connection);
    edgeIds.add(edge.id);
  }
}
