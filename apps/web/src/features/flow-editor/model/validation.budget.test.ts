import { edgeIdSchema, nodeIdSchema, type FlowEdge, type FlowNode } from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';

import { fixtureCatalogIndex } from '../../../test/fixtures/catalog';
import { createTestFlowStore, seedFlow } from '../../flow-document/testing';
import { FlowValidationService } from './flow-validation-service';

const NODE_COUNT = 500;
const BUDGET_MS = 300;

/** 500 nodos con expresiones que se refieren a nodos anteriores y 1 000 conexiones sin ciclos (i → i+1, i → i+2). */
function largeFlow(): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const nodes: FlowNode[] = [
    {
      id: nodeIdSchema.parse('n0'),
      key: 'n0',
      type: 'core.manualTrigger',
      typeVersion: 1,
      label: 'Inicio',
      parameters: {},
      position: { x: 0, y: 0 },
    },
  ];
  for (let index = 1; index < NODE_COUNT; index += 1) {
    nodes.push({
      id: nodeIdSchema.parse(`n${index}`),
      key: `n${index}`,
      type: 'core.sendEmail',
      typeVersion: 1,
      label: `Enviar ${index}`,
      parameters: {
        to: { $expr: `{{ nodes.n${index - 1}.output.messageId }}@example.com` },
        subject: `Asunto ${index}`,
      },
      position: { x: (index % 20) * 300, y: Math.floor(index / 20) * 160 },
    });
  }
  const edges: FlowEdge[] = [];
  for (let index = 0; index < NODE_COUNT && edges.length < 1000; index += 1) {
    for (const step of [1, 2]) {
      const target = index + step;
      if (target >= NODE_COUNT || edges.length >= 1000) continue;
      edges.push({
        id: edgeIdSchema.parse(`e${index}-${target}`),
        source: { nodeId: nodeIdSchema.parse(`n${index}`), port: 'main' },
        target: { nodeId: nodeIdSchema.parse(`n${target}`), port: 'main' },
      });
    }
  }
  // i → i+1 e i → i+2 dan 997 conexiones: se completan con saltos de 3.
  for (let index = 0; edges.length < 1000; index += 1) {
    edges.push({
      id: edgeIdSchema.parse(`x${index}`),
      source: { nodeId: nodeIdSchema.parse(`n${index}`), port: 'main' },
      target: { nodeId: nodeIdSchema.parse(`n${index + 3}`), port: 'main' },
    });
  }
  return { nodes, edges };
}

describe('presupuesto de validación', () => {
  it('con 500 nodos y 1 000 conexiones, revalidar después de cambiar un nodo tarda menos de 300 ms', () => {
    const store = createTestFlowStore();
    const flow = largeFlow();
    expect(flow.edges).toHaveLength(1000);
    seedFlow(store, flow);
    const service = new FlowValidationService({
      store,
      catalog: fixtureCatalogIndex,
      getBoardContext: () => undefined,
      schedule: () => () => {},
    });
    service.start();
    expect(service.getSnapshot().diagnostics.length).toBeGreaterThanOrEqual(0);

    store.setNodeLabel(nodeIdSchema.parse('n250'), 'Enviar otra cosa');
    const started = performance.now();
    service.refresh();
    const elapsed = performance.now() - started;

    expect(store.getSnapshot().definition.nodes).toHaveLength(NODE_COUNT);
    expect(elapsed).toBeLessThan(BUDGET_MS);
  });
});
