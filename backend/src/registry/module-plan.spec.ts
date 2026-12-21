import { planModules } from './module-plan';
import type { AbstractModule, CompositionDocument } from '../composition/types';
import type { ConcreteModuleInput } from '../build-worker/module-assembly';

function fixture() {
  const offer = { id:'catalog', contractId:'commerce.catalog', version:'1.0.0', binding:'in-process', features:{shape:'rows'} };
  const need = { ...offer, features:{shape:'array'} };
  const producer: AbstractModule = {id:'producer',name:'Producer',type:'service',runtime:'node',version:'1.0.0',provides:[offer],requires:[]};
  const consumer: AbstractModule = {id:'consumer',name:'Consumer',type:'ui',runtime:'node',version:'1.0.0',provides:[],requires:[need]};
  const doc: CompositionDocument = {schemaVersion:1,revision:0,drivers:[],modules:[producer,consumer],
    contracts:[{id:'commerce.catalog',name:'Catalog',version:'1.0.0',bindings:['in-process'],features:{shape:'string'},requiresDriver:false}],
    blueprints:[{id:'app',name:'App',nodes:[{id:'p',moduleId:'producer',position:{x:0,y:0}},{id:'c',moduleId:'consumer',position:{x:1,y:0}}],
      edges:[{id:'link',source:'p',sourcePort:'catalog',target:'c',targetPort:'catalog'}]}]};
  const modules: ConcreteModuleInput[] = [producer,consumer].map((manifest,i) => ({
    nodeId:i ? 'c' : 'p', manifest:{...manifest,entrypoint:'src/index.mjs'}, files:[{path:'src/index.mjs',content:'export const createModule = () => {};'}],
  }));
  return {doc,modules};
}

describe('concrete module planning', () => {
  it('rejects mismatched shapes unless the connection explicitly requests an adapter', () => {
    const {doc,modules} = fixture();
    expect(() => planModules(doc,'app',modules,[])).toThrow();
    const plan = planModules(doc,'app',modules,['link']);
    expect(plan.assembly.nodeOrder).toEqual(['p','c']);
    expect(plan.adapters).toHaveLength(1);
    expect(plan.adapters[0].request.targetPort).toMatchObject({features:{shape:'array'}});
    expect(doc.modules[1].requires[0].features.shape).toBe('array');
  });
  it('does not use AI to bypass incompatible bindings or drivers', () => {
    const {doc,modules} = fixture();
    doc.modules[1].requires[0].binding = 'http';
    expect(() => planModules(doc,'app',modules,['link'])).toThrow();
    doc.modules[1].requires[0].binding = 'in-process';
    doc.blueprints[0].edges[0].driverId = 'driver';
    expect(() => planModules(doc,'app',modules,['link'])).toThrow();
  });
  it('requires one concrete selection per node', () => {
    const {doc,modules} = fixture();
    expect(() => planModules(doc,'app',modules.slice(0,1),['link'])).toThrow();
  });
});
