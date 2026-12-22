import { NotFoundException } from '@nestjs/common';
import type { ContractDefinition, PortDefinition } from '../composition/types';
import { BlueprintCompatibilityService, checkBlueprintPortPair } from './blueprint-compatibility.service';

const offer: PortDefinition = { id: 'rows', contractId: 'catalog', version: '1.0.0', binding: 'local', features: { shape: 'rows' } };
const need: PortDefinition = { ...offer, id: 'input' };
const edge = { id: 'edge', source: 'store', target: 'view', sourcePort: 'rows', targetPort: 'input' };
const contract: ContractDefinition = { id: 'catalog', name: 'Catalog', version: '1.0.0', bindings: ['local'],
  requiresDriver: false, features: { shape: 'string' } };

describe('saved Blueprint compatibility', () => {
  it('distinguishes direct matches, feature adapters, and interfaces that cannot use a shape adapter', () => {
    expect(checkBlueprintPortPair(edge, [offer], [need], [])).toMatchObject({ status: 'compatible' });
    expect(checkBlueprintPortPair(edge, [offer], [{ ...need, features: { shape: 'array' } }], [contract]))
      .toMatchObject({ status: 'needs-adapter', reason: expect.stringContaining('shape') });
    expect(checkBlueprintPortPair(edge, [offer], [{ ...need, binding: 'http' }], [contract]))
      .toMatchObject({ status: 'incompatible', reason: 'Port bindings differ.' });
    expect(checkBlueprintPortPair(edge, [offer], [{ ...need, version: '2.0.0' }], [contract]))
      .toMatchObject({ status: 'incompatible', reason: 'Contract versions differ.' });
    expect(checkBlueprintPortPair(edge, [offer], [need], [{ ...contract, requiresDriver: true }]))
      .toMatchObject({ status: 'incompatible', reason: expect.stringContaining('requires a driver') });
    expect(checkBlueprintPortPair({ ...edge, sourcePort: 'retired' }, [offer], [need], []))
      .toMatchObject({ status: 'incompatible', reason: expect.stringContaining('pinned versions') });
  });

  it('checks the saved revision and lists required ports that lack a binding', async () => {
    const canvas = { revision: 4, nodes: [{ id: 'store', moduleVersionId: 'v1' }, { id: 'view', moduleVersionId: 'v2' }],
      edges: [{ ...edge, sourcePort: undefined, targetPort: undefined }] };
    const projects = { blueprint: jest.fn().mockResolvedValue(canvas) };
    const composition = { get: jest.fn().mockResolvedValue({ contracts: [contract] }) };
    const hub = { visibleManifests: jest.fn().mockResolvedValue(new Map([
      ['v1', { provides: [offer], requires: [] }], ['v2', { provides: [], requires: [need] }],
    ])) };
    const service = new BlueprintCompatibilityService(projects as never, composition as never, hub as never);
    const result = await service.check('owner', 'project', 'Bearer local');
    expect(result).toMatchObject({ revision: 4, edges: [{ status: 'unbound' }], missing: [{ nodeId: 'view', portId: 'input' }] });
    expect(projects.blueprint).toHaveBeenCalledWith('owner', 'project');
    expect(hub.visibleManifests).toHaveBeenCalledWith('Bearer local');

    hub.visibleManifests.mockClear();
    projects.blueprint.mockRejectedValueOnce(new NotFoundException());
    await expect(service.check('other', 'project', 'Bearer other')).rejects.toThrow(NotFoundException);
    expect(hub.visibleManifests).not.toHaveBeenCalled();
  });
});
