import { BadRequestException } from '@nestjs/common';
import type { CompositionBlueprint } from '../composition/types';
import type { ConcreteModuleInput } from '../build-worker/module-assembly';
import { readBlueprint } from '../projects/blueprint';
import type { HubSelection } from '../registry/hub-client';

const canvasId = 'arcline.saved-canvas';
const rolePrefix = 'arcline.role.';
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
type PostgresSettings = { mode?: 'pool' | 'direct'; database: boolean; config: Record<string, unknown> };
const boundedInt = (value: unknown, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= max;

/** Use the current saved canvas for specific versions and schema choices. Lab example builds retain their existing inputs. */
export function canvasBuildSettings(graph: CompositionBlueprint, saved: unknown,
  selections: Record<string, HubSelection>, modelRevision: number,
  manifests = new Map<string, Pick<ConcreteModuleInput['manifest'], 'provides' | 'requires'>>()) {
  const postgres = new Map<string, PostgresSettings>();
  if (graph.id !== canvasId) return { postgres, useProjectSchema: true };
  const canvas = readBlueprint(saved);
  const nodes = new Map(canvas.nodes.map(node => [node.id, { versionId: node.moduleVersionId, config: record(node.config) }]));
  const categoryNodes = [...nodes].filter(([, node]) => typeof record(node.config.arclineNode).role === 'string' ||
    typeof node.versionId === 'string' && node.versionId.startsWith(rolePrefix));
  const edges = new Map(canvas.edges.map(edge => [edge.id, edge]));
  const hasBindings = canvas.edges.some(edge => edge.sourcePort !== undefined && edge.targetPort !== undefined);
  const hasPostgres = [...manifests.values()].some(manifest =>
    manifest.provides.some(port => port.contractId === 'sql.postgres'));
  if (!categoryNodes.length && !hasBindings && !hasPostgres) return { postgres, useProjectSchema: true };
  if (nodes.size !== graph.nodes.length || graph.nodes.some(node => !nodes.has(node.id)) ||
    edges.size !== graph.edges.length || graph.edges.some(edge => {
      const savedEdge = edges.get(edge.id);
      return savedEdge?.source !== edge.source || savedEdge.target !== edge.target ||
        (savedEdge.sourcePort !== undefined && savedEdge.sourcePort !== edge.sourcePort) ||
        (savedEdge.targetPort !== undefined && savedEdge.targetPort !== edge.targetPort);
    })) {
    throw new BadRequestException('Save the current Blueprint and its connection checks before building.');
  }

  let databaseNodes = 0;
  let useProjectSchema = false;
  for (const node of graph.nodes) {
    const savedNode = nodes.get(node.id)!;
    const manifest = manifests.get(node.id);
    const offersPostgres = manifest?.provides.some(port => port.contractId === 'sql.postgres');
    const needsPostgres = manifest?.requires.some(port => port.contractId === 'sql.postgres');
    const role = record(savedNode.config.arclineNode).role ??
      (offersPostgres ? needsPostgres ? 'postgresql-connector' : 'postgresql' : undefined);
    if (typeof savedNode.versionId === 'string' && savedNode.versionId.startsWith(rolePrefix)) {
      throw new BadRequestException('Choose a ModuleHub implementation for each Blueprint node.');
    }
    if ((hasBindings || typeof role === 'string') && selections[node.id]?.versionId !== savedNode.versionId) {
      throw new BadRequestException('Use the ModuleHub version saved on each Blueprint node.');
    }
    if (role !== 'postgresql' && role !== 'postgresql-connector') continue;
    const database = role === 'postgresql';
    const pg = record(savedNode.config.postgres);
    const mode = pg.connectionMode === 'pool' || pg.connectionMode === 'direct' ? pg.connectionMode : undefined;
    const config: Record<string, unknown> = mode ? { connectionMode: mode } : {};
    if (database) {
      databaseNodes++;
      const schema = record(pg.schema);
      if (schema.kind === 'custom-sql') {
        throw new BadRequestException('Custom SQL is a draft. Select a Data Designer schema or clear the SQL draft before building.');
      }
      if (schema.kind === 'saved-model') {
        if (schema.revision !== modelRevision || !boundedInt(modelRevision, Number.MAX_SAFE_INTEGER)) {
          throw new BadRequestException('Re-select the current saved data model in PostgreSQL node settings.');
        }
        useProjectSchema = true;
      }
      if (typeof pg.databaseName === 'string' && pg.databaseName.trim()) {
        const name = pg.databaseName.trim();
        if (!/^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/.test(name)) {
          throw new BadRequestException('Enter a PostgreSQL database name using letters, digits and underscores, starting with a letter or underscore.');
        }
        config.databaseName = name;
      }
    } else {
      if (mode !== 'direct' && boundedInt(pg.poolMax, 100)) config.poolMax = pg.poolMax;
      if (boundedInt(pg.timeoutMs, 60000)) config.timeoutMs = pg.timeoutMs;
    }
    postgres.set(node.id, { mode, database, config });
  }
  if (useProjectSchema && databaseNodes > 1) {
    throw new BadRequestException('This build supports applying a saved schema to one PostgreSQL database node.');
  }
  return { postgres, useProjectSchema: databaseNodes === 0 || useProjectSchema };
}

export function applyPostgresSettings(module: ConcreteModuleInput, settings: PostgresSettings | undefined) {
  if (!settings) return module;
  const ports = settings.database ? module.manifest.provides : module.manifest.requires;
  const binding = settings.mode === 'pool' ? 'postgres-pool' : settings.mode === 'direct' ? 'postgres-wire' : undefined;
  if (!ports.some(port => port.contractId === 'sql.postgres' && (!binding || port.binding === binding)) ||
      (!settings.database && !module.manifest.provides.some(port => port.contractId === 'sql.postgres'))) {
    throw new BadRequestException('The selected PostgreSQL implementation does not support the connection mode. Check its port binding in Blueprint.');
  }
  return { ...module, config: { ...module.config, postgres: settings.config } };
}
