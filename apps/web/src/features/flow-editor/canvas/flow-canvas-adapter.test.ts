import { edgeIdSchema, nodeIdSchema, type FlowEdge, type FlowNode } from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';

import { fixtureCatalogIndex } from '../../../test/fixtures/catalog';
import { createTestFlowStore, seedFlow } from '../../flow-document/testing';
import { EMPTY_SUMMARY } from '../model/flow-validation-service';
import {
  inputHandleId,
  outputHandleId,
  portFromHandle,
  toCanvasEdges,
  toCanvasNodes,
  type FlowCanvasEdge,
  type FlowCanvasNode,
} from './flow-canvas-adapter';

const n = (id: string) => nodeIdSchema.parse(id);

function node(id: string, type: string, label = id): FlowNode {
  return { id: n(id), key: id, type, typeVersion: 1, label, parameters: {}, position: { x: 0, y: 0 } };
}

function edge(id: string, source: string, sourcePort: string, target: string, targetPort = 'main'): FlowEdge {
  return {
    id: edgeIdSchema.parse(id),
    source: { nodeId: n(source), port: sourcePort },
    target: { nodeId: n(target), port: targetPort },
  };
}

function setup() {
  const store = createTestFlowStore();
  seedFlow(store, {
    nodes: [
      node('start', 'core.manualTrigger', 'Inicio'),
      node('cond', 'core.condition', '¿Hay lugar?'),
      node('mail', 'core.sendEmail', 'Avisar'),
    ],
    edges: [
      edge('e1', 'start', 'main', 'cond'),
      edge('e2', 'cond', 'true', 'mail'),
      edge('e3', 'cond', 'maybe', 'mail'),
      edge('e4', 'cond', 'false', 'ghost-node'),
    ],
  });
  const build = (previous: { nodes: FlowCanvasNode[]; edges: FlowCanvasEdge[] }) => {
    const snapshot = store.getSnapshot();
    const nodes = toCanvasNodes({
      snapshot,
      catalog: fixtureCatalogIndex,
      previous: previous.nodes,
      getIssues: () => EMPTY_SUMMARY,
      entering: new Set(),
      describedBy: 'help',
    });
    return { nodes, edges: toCanvasEdges({ snapshot, nodes, previous: previous.edges }) };
  };
  return { store, build };
}

describe('flow-canvas-adapter', () => {
  it('conserva la identidad de los nodos y conexiones que no cambiaron', () => {
    const { store, build } = setup();
    const first = build({ nodes: [], edges: [] });
    store.setNodeLabel(n('mail'), 'Avisar por email');
    const second = build(first);

    const byId = (graph: typeof first, id: string) => graph.nodes.find((item) => item.id === id);
    expect(byId(second, 'start')).toBe(byId(first, 'start'));
    expect(byId(second, 'cond')).toBe(byId(first, 'cond'));
    expect(byId(second, 'mail')).not.toBe(byId(first, 'mail'));
    expect(byId(second, 'mail')?.ariaLabel).toContain('Avisar por email');
    expect(second.edges.find((item) => item.id === 'e1')).toBe(first.edges.find((item) => item.id === 'e1'));
  });

  it('omite las conexiones a nodos que no existen', () => {
    const { build } = setup();
    const { edges } = build({ nodes: [], edges: [] });
    expect(edges.map((item) => item.id)).toEqual(['e1', 'e2', 'e3']);
  });

  it('dibuja un puerto fantasma para una conexión a un puerto que no existe', () => {
    const { build } = setup();
    const { nodes, edges } = build({ nodes: [], edges: [] });
    const cond = nodes.find((item) => item.id === 'cond');
    expect(cond?.data.outputs.map((port) => [port.name, port.origin, port.connected])).toEqual([
      ['true', 'static', true],
      ['false', 'static', false],
      ['maybe', 'ghost', true],
    ]);
    expect(edges.find((item) => item.id === 'e3')?.data?.tone).toBe('ghost');
  });

  it('usa un handle por puerto (in:<puerto> y out:<puerto>) y la etiqueta si hay varias salidas', () => {
    const { build } = setup();
    const { nodes, edges } = build({ nodes: [], edges: [] });
    expect(edges.find((item) => item.id === 'e2')).toMatchObject({
      sourceHandle: 'out:true',
      targetHandle: 'in:main',
      data: { portLabel: 'Sí', tone: 'normal' },
    });
    expect(edges.find((item) => item.id === 'e1')?.data?.portLabel).toBeNull();
    expect(nodes.find((item) => item.id === 'start')?.data.inputs).toEqual([]);
    expect(inputHandleId('main')).toBe('in:main');
    expect(outputHandleId('case:a')).toBe('out:case:a');
    expect(portFromHandle('out:case:a', 'output')).toBe('case:a');
    expect(portFromHandle('in:main', 'output')).toBeNull();
  });

  it('nombre accesible y atributos del nodo', () => {
    const { build } = setup();
    const { nodes } = build({ nodes: [], edges: [] });
    const cond = nodes.find((item) => item.id === 'cond');
    expect(cond?.ariaLabel).toBe('¿Hay lugar?, Condición (Lógica). Clave: cond.');
    expect(cond?.domAttributes).toEqual({ 'aria-roledescription': 'nodo', 'aria-describedby': 'help' });
  });
});
