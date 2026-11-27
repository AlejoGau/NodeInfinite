import { edgeIdSchema, nodeIdSchema, type FlowEdge, type FlowNode } from '@nodeinfinite/contracts';
import { createFlowValidator } from '@nodeinfinite/flow-rules';
import { describe, expect, it } from 'vitest';

import { fixtureCatalogIndex } from '../../../test/fixtures/catalog';
import { createTestFlowStore, seedFlow } from '../../flow-document/testing';
import { buildStepsOutline } from './steps-outline';

const n = (id: string) => nodeIdSchema.parse(id);

function node(id: string, type: string, y: number): FlowNode {
  return {
    id: n(id),
    key: id,
    type,
    typeVersion: 1,
    label: `Nodo ${id}`,
    parameters: {},
    position: { x: 0, y },
  };
}

function edge(id: string, source: string, port: string, target: string): FlowEdge {
  return {
    id: edgeIdSchema.parse(id),
    source: { nodeId: n(source), port },
    target: { nodeId: n(target), port: 'main' },
  };
}

function outline(nodes: readonly FlowNode[], edges: readonly FlowEdge[]) {
  const store = createTestFlowStore();
  seedFlow(store, { nodes: [...nodes], edges: [...edges] });
  const snapshot = store.getSnapshot();
  const validation = createFlowValidator({ catalog: fixtureCatalogIndex, mode: 'draft' }).validate(
    snapshot.definition,
  );
  return buildStepsOutline(snapshot, fixtureCatalogIndex, validation);
}

describe('buildStepsOutline', () => {
  it('ordena los nodos en orden topológico, no por posición', () => {
    // El disparador está abajo en el lienzo, pero va primero.
    const rows = outline(
      [node('c', 'core.wait', 0), node('a', 'core.manualTrigger', 500), node('b', 'core.condition', 200)],
      [edge('e1', 'a', 'main', 'b'), edge('e2', 'b', 'true', 'c'), edge('e3', 'b', 'false', 'ghost')],
    );
    expect(rows.map((row) => row.nodeId)).toEqual(['a', 'b', 'c']);
    const [first, second, third] = rows;
    expect(first?.typeName).toBe('Disparador manual');
    expect(first?.outgoing).toEqual([{ edgeId: 'e1', nodeId: 'b', nodeLabel: 'Nodo b', port: 'main' }]);
    // Con varias salidas, la conexión lleva la etiqueta del puerto; la que va a un nodo inexistente no aparece.
    expect(second?.outgoing).toEqual([
      { edgeId: 'e2', nodeId: 'c', nodeLabel: 'Nodo c', port: 'true', portLabel: 'Sí' },
    ]);
    expect(third?.incoming).toEqual([
      { edgeId: 'e2', nodeId: 'b', nodeLabel: 'Nodo b', port: 'true', portLabel: 'Sí' },
    ]);
  });

  it('con un ciclo, ordena por posición', () => {
    const rows = outline(
      [node('x', 'core.wait', 300), node('y', 'core.wait', 100)],
      [edge('e1', 'x', 'main', 'y'), edge('e2', 'y', 'main', 'x')],
    );
    expect(rows.map((row) => row.nodeId)).toEqual(['y', 'x']);
  });

  it('cuenta errores y advertencias de cada nodo', () => {
    const [row] = outline([node('mail', 'core.sendEmail', 0)], []);
    expect((row?.errorCount ?? 0) + (row?.warningCount ?? 0)).toBeGreaterThan(0);
  });
});
