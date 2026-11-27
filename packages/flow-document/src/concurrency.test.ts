import type { BindingId, EdgeId, FlowNode, NodeId, ProcessId } from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { getFlowRoots } from './layout';
import { readFlowDocument } from './read';
import {
  ensureMeta,
  getNodeMap,
  setNodeField,
  setNodeParameter,
  writeBinding,
  writeEdge,
  writeNode,
} from './write';

/**
 * Dos clientes que editan sin verse y después se sincronizan (docs/12-vista-tecnica.md §4.1). Cada caso verifica
 * qué queda y que los dos documentos terminan iguales.
 */

function node(id: string, parameters: FlowNode['parameters'] = {}): FlowNode {
  return {
    id: id as NodeId,
    key: `paso_${id}`,
    type: 'core.switch',
    typeVersion: 1,
    label: `Paso ${id}`,
    parameters,
    position: { x: 0, y: 0 },
  };
}

function exchange(from: Y.Doc, to: Y.Doc): void {
  Y.applyUpdate(to, Y.encodeStateAsUpdate(from, Y.encodeStateVector(to)));
}

function sync(a: Y.Doc, b: Y.Doc): void {
  exchange(a, b);
  exchange(b, a);
}

/** Dos clientes que arrancan del mismo estado. */
function twoClients(initial: (doc: Y.Doc) => void): readonly [Y.Doc, Y.Doc] {
  const a = new Y.Doc();
  const b = new Y.Doc();
  a.transact(() => initial(a));
  sync(a, b);
  return [a, b];
}

function edit(doc: Y.Doc, change: (doc: Y.Doc) => void): void {
  doc.transact(() => change(doc));
}

function nodeMap(doc: Y.Doc, id: string): Y.Map<unknown> {
  const map = getNodeMap(getFlowRoots(doc), id as NodeId);
  if (!map) throw new Error(`Falta el nodo ${id}`);
  return map;
}

function expectConverged(a: Y.Doc, b: Y.Doc) {
  const readA = readFlowDocument(a);
  expect(readFlowDocument(b)).toEqual(readA);
  return readA.definition;
}

describe('ediciones concurrentes del documento del flujo', () => {
  it('mover un nodo y editar uno de sus parámetros conserva los dos cambios', () => {
    const [a, b] = twoClients((doc) => writeNode(getFlowRoots(doc), node('n1', { value: 'x' })));

    edit(a, (doc) => setNodeField(nodeMap(doc, 'n1'), 'position', { x: 300, y: 120 }));
    edit(b, (doc) => setNodeParameter(nodeMap(doc, 'n1'), 'value', { $expr: '{{ nodes.a.output.tipo }}' }));
    sync(a, b);

    const [merged] = expectConverged(a, b).nodes;
    expect(merged?.position).toEqual({ x: 300, y: 120 });
    expect(merged?.parameters.value).toEqual({ $expr: '{{ nodes.a.output.tipo }}' });
  });

  it('editar dos parámetros distintos del mismo nodo conserva los dos', () => {
    const [a, b] = twoClients((doc) => writeNode(getFlowRoots(doc), node('n1', { value: 'x', cases: [] })));

    edit(a, (doc) => setNodeParameter(nodeMap(doc, 'n1'), 'value', 'y'));
    edit(b, (doc) =>
      setNodeParameter(nodeMap(doc, 'n1'), 'cases', [{ id: 'c1', label: 'Sí', equals: true }]),
    );
    sync(a, b);

    const [merged] = expectConverged(a, b).nodes;
    expect(merged?.parameters).toEqual({ value: 'y', cases: [{ id: 'c1', label: 'Sí', equals: true }] });
  });

  it('dos clientes que editan el mismo parámetro: gana uno, igual en los dos (límite documentado)', () => {
    const [a, b] = twoClients((doc) => writeNode(getFlowRoots(doc), node('n1', { cases: [] })));

    edit(a, (doc) => setNodeParameter(nodeMap(doc, 'n1'), 'cases', [{ id: 'a' }]));
    edit(b, (doc) => setNodeParameter(nodeMap(doc, 'n1'), 'cases', [{ id: 'b' }]));
    sync(a, b);

    const [merged] = expectConverged(a, b).nodes;
    expect([[{ id: 'a' }], [{ id: 'b' }]]).toContainEqual(merged?.parameters.cases);
  });

  it('dos writeBinding del mismo elemento dejan un solo vínculo', () => {
    const [a, b] = twoClients((doc) => {
      writeNode(getFlowRoots(doc), node('n1'));
      writeNode(getFlowRoots(doc), node('n2'));
    });

    edit(a, (doc) =>
      writeBinding(getFlowRoots(doc), {
        id: 'b-a' as BindingId,
        elementId: 'el-1',
        nodeIds: ['n1' as NodeId],
      }),
    );
    edit(b, (doc) =>
      writeBinding(getFlowRoots(doc), {
        id: 'b-b' as BindingId,
        elementId: 'el-1',
        nodeIds: ['n2' as NodeId],
      }),
    );
    sync(a, b);

    const { bindings, nodes } = expectConverged(a, b);
    expect(bindings).toHaveLength(1);
    expect(['b-a', 'b-b']).toContain(bindings[0]?.id);
    // El otro nodo queda sin vincular, a la vista.
    expect(nodes.map((item) => item.id)).toEqual(['n1', 'n2']);
  });

  it('una conexión hacia un nodo borrado en paralelo queda en la definition', () => {
    const [a, b] = twoClients((doc) => {
      writeNode(getFlowRoots(doc), node('n1'));
      writeNode(getFlowRoots(doc), node('n2'));
    });

    edit(a, (doc) => getFlowRoots(doc).nodes.delete('n2'));
    edit(b, (doc) =>
      writeEdge(getFlowRoots(doc), {
        id: 'e1' as EdgeId,
        source: { nodeId: 'n1' as NodeId, port: 'main' },
        target: { nodeId: 'n2' as NodeId, port: 'main' },
      }),
    );
    sync(a, b);

    const { nodes, edges } = expectConverged(a, b);
    expect(nodes.map((item) => item.id)).toEqual(['n1']);
    expect(edges).toEqual([
      { id: 'e1', source: { nodeId: 'n1', port: 'main' }, target: { nodeId: 'n2', port: 'main' } },
    ]);
  });

  it('dos clientes que inicializan la meta a la vez terminan con la misma meta', () => {
    const a = new Y.Doc();
    const b = new Y.Doc();

    edit(a, (doc) => ensureMeta(getFlowRoots(doc), 'frame-1' as ProcessId));
    edit(b, (doc) => ensureMeta(getFlowRoots(doc), 'frame-1' as ProcessId));
    sync(a, b);

    expectConverged(a, b);
    expect(readFlowDocument(a).meta).toEqual({ schemaVersion: 1, processId: 'frame-1' });
  });
});
