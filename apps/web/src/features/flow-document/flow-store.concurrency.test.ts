import { nodeIdSchema, type FlowNode, type NodeId } from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import type { FlowStore, NewNode } from './flow-store';
import { createTestFlowStore, seedFlow } from './testing';

/**
 * Los casos de docs/12-vista-tecnica.md §13 que tocan el documento: dos usuarios con sus stores, cada uno con su Y.Doc,
 * que cambian a la vez y después se sincronizan con applyUpdate.
 */

const id = (value: string): NodeId => nodeIdSchema.parse(value);

function node(nodeId: string, key: string, overrides: Partial<FlowNode> = {}): FlowNode {
  return {
    id: id(nodeId),
    key,
    type: 'core.sendEmail',
    typeVersion: 1,
    label: key,
    parameters: {},
    position: { x: 0, y: 0 },
    ...overrides,
  };
}

function newNode(key: string): NewNode {
  return {
    key,
    type: 'core.sendEmail',
    typeVersion: 1,
    label: key,
    parameters: {},
    position: { x: 0, y: 0 },
  };
}

/** Intercambia lo que le falta a cada uno: después, los dos documentos son iguales. */
function sync(a: FlowStore, b: FlowStore): void {
  const toB = Y.encodeStateAsUpdate(a.doc, Y.encodeStateVector(b.doc));
  const toA = Y.encodeStateAsUpdate(b.doc, Y.encodeStateVector(a.doc));
  Y.applyUpdate(b.doc, toB);
  Y.applyUpdate(a.doc, toA);
}

/** Dos usuarios que parten del mismo flujo, con ids que no chocan. */
function twoUsers(nodes: readonly FlowNode[] = [node('n1', 'recibir'), node('n2', 'confirmar')]) {
  const ana = createTestFlowStore({ processId: 'p-1', idPrefix: 'ana-' });
  seedFlow(ana, { nodes: [...nodes] });
  ana.initialize();
  const beto = createTestFlowStore({ processId: 'p-1', idPrefix: 'beto-' });
  sync(ana, beto);
  beto.initialize();
  return { ana, beto };
}

function expectSameDefinition(a: FlowStore, b: FlowStore): void {
  expect(a.getSnapshot().definition).toEqual(b.getSnapshot().definition);
}

describe('FlowStore · concurrencia', () => {
  it('(1) uno mueve un nodo y otro edita uno de sus parámetros: se conservan los dos', () => {
    const { ana, beto } = twoUsers();
    ana.moveNodes([{ id: id('n2'), position: { x: 320, y: 48 } }]);
    beto.setParameter(id('n2'), 'subject', 'Tu turno');
    sync(ana, beto);

    expect(ana.getNode(id('n2'))).toMatchObject({
      position: { x: 320, y: 48 },
      parameters: { subject: 'Tu turno' },
    });
    expectSameDefinition(ana, beto);
  });

  it('(2) dos editan parámetros distintos del mismo nodo: se conservan los dos', () => {
    const { ana, beto } = twoUsers();
    ana.setParameter(id('n2'), 'to', 'ana@example.com');
    beto.setParameter(id('n2'), 'subject', 'Tu turno');
    sync(ana, beto);

    expect(beto.getNode(id('n2'))?.parameters).toEqual({ to: 'ana@example.com', subject: 'Tu turno' });
    expectSameDefinition(ana, beto);
  });

  it('(3) dos convierten el mismo elemento: queda un vínculo y el otro nodo queda sin vincular, a la vista', () => {
    const { ana, beto } = twoUsers([]);
    const fromAna = ana.convertElement({ elementId: 'el-1', node: newNode('de_ana') }, 'board');
    const fromBeto = beto.convertElement({ elementId: 'el-1', node: newNode('de_beto') }, 'board');
    sync(ana, beto);

    const snapshot = ana.getSnapshot();
    expect(snapshot.definition.nodes).toHaveLength(2);
    expect(snapshot.definition.bindings).toHaveLength(1);
    const bound = snapshot.definition.bindings[0]?.nodeIds ?? [];
    expect(bound).toHaveLength(1);
    const ids = [fromAna, fromBeto].map((result) => (result.ok ? result.value.nodeId : null));
    expect(ids).toContain(bound[0]);
    const unbound = ids.filter((nodeId) => nodeId !== bound[0]);
    expect(unbound).toHaveLength(1);
    expect(snapshot.bindingByNodeId.has(unbound[0] ?? id('none'))).toBe(false);
    expectSameDefinition(ana, beto);
  });

  it('(4) uno conecta hacia un nodo que otro borró: la conexión queda en el documento y vuelve con deshacer', () => {
    const { ana, beto } = twoUsers();
    const edge = ana.connect({ nodeId: id('n1'), port: 'main' }, { nodeId: id('n2'), port: 'main' });
    beto.removeNodes([id('n2')]);
    sync(ana, beto);

    expect(edge.ok).toBe(true);
    const snapshot = beto.getSnapshot();
    expect(snapshot.nodesById.has(id('n2'))).toBe(false);
    expect(snapshot.definition.edges).toHaveLength(1);
    expect(snapshot.definition.edges[0]?.target.nodeId).toBe('n2');

    expect(beto.undo()).toBe(true);
    sync(ana, beto);
    expect(ana.getSnapshot().nodesById.has(id('n2'))).toBe(true);
    expect(ana.getSnapshot().definition.edges).toHaveLength(1);
  });

  it('(5) uno quita un caso del Switch mientras otro conecta su salida: la conexión al puerto viejo queda', () => {
    const cases = [
      { id: 'c1', label: 'Sí' },
      { id: 'c2', label: 'No' },
    ];
    const { ana, beto } = twoUsers([
      node('n1', 'switch', { parameters: { cases } }),
      node('n2', 'confirmar'),
    ]);
    ana.setParameter(id('n1'), 'cases', [cases[0] ?? {}], { pruneOutputPorts: ['case:c2'] });
    beto.connect({ nodeId: id('n1'), port: 'case:c2' }, { nodeId: id('n2'), port: 'main' });
    sync(ana, beto);

    const snapshot = ana.getSnapshot();
    expect(snapshot.nodesById.get(id('n1'))?.parameters.cases).toEqual([cases[0]]);
    expect(snapshot.definition.edges.map((edge) => edge.source.port)).toEqual(['case:c2']);
    expectSameDefinition(ana, beto);
  });

  it('(6) uno renombra una clave mientras otro escribe la vieja: la referencia vieja queda para el diagnóstico', () => {
    const { ana, beto } = twoUsers([
      node('n1', 'recibir'),
      node('n2', 'confirmar', { parameters: { to: { $expr: '{{ nodes.recibir.output.email }}' } } }),
      node('n3', 'avisar'),
    ]);
    ana.applyNodeKeyRename({
      nodeId: id('n1'),
      newKey: 'recibir_turno',
      parameterUpdates: [
        { nodeId: id('n2'), name: 'to', value: { $expr: '{{ nodes.recibir_turno.output.email }}' } },
      ],
    });
    beto.setParameter(id('n3'), 'subject', { $expr: 'Hola {{ nodes.recibir.output.nombre }}' });
    sync(ana, beto);

    const snapshot = beto.getSnapshot();
    expect(snapshot.nodesById.get(id('n1'))?.key).toBe('recibir_turno');
    expect(snapshot.nodesById.get(id('n2'))?.parameters.to).toEqual({
      $expr: '{{ nodes.recibir_turno.output.email }}',
    });
    expect(snapshot.nodesById.get(id('n3'))?.parameters.subject).toEqual({
      $expr: 'Hola {{ nodes.recibir.output.nombre }}',
    });
    expect(snapshot.nodeIdByKey.has('recibir')).toBe(false);
    expectSameDefinition(ana, beto);
  });

  it('(7) dos ponen la misma clave: quedan repetidas y nodeIdByKey da el id menor', () => {
    const { ana, beto } = twoUsers();
    ana.applyNodeKeyRename({ nodeId: id('n2'), newKey: 'avisar', parameterUpdates: [] });
    beto.applyNodeKeyRename({ nodeId: id('n1'), newKey: 'avisar', parameterUpdates: [] });
    sync(ana, beto);

    const snapshot = ana.getSnapshot();
    expect(snapshot.definition.nodes.map((item) => item.key)).toEqual(['avisar', 'avisar']);
    expect(snapshot.nodeIdByKey.get('avisar')).toBe('n1');
    expectSameDefinition(ana, beto);
  });

  it('(8) la misma conexión creada dos veces queda repetida (la informa validateFlow)', () => {
    const { ana, beto } = twoUsers();
    ana.connect({ nodeId: id('n1'), port: 'main' }, { nodeId: id('n2'), port: 'main' });
    beto.connect({ nodeId: id('n1'), port: 'main' }, { nodeId: id('n2'), port: 'main' });
    sync(ana, beto);

    const edges = ana.getSnapshot().definition.edges;
    expect(edges).toHaveLength(2);
    expect(new Set(edges.map((edge) => edge.id)).size).toBe(2);
    expect(ana.connect({ nodeId: id('n1'), port: 'main' }, { nodeId: id('n2'), port: 'main' })).toEqual({
      ok: false,
      error: { code: 'EDGE_DUPLICATE' },
    });
  });

  it('(9) un nodo vinculado a dos elementos: bindingByNodeId da el de elementId menor', () => {
    const { ana, beto } = twoUsers();
    ana.bindElement('el-b', [id('n1')], 'board');
    beto.bindElement('el-a', [id('n1')], 'board');
    sync(ana, beto);

    const snapshot = beto.getSnapshot();
    expect(snapshot.definition.bindings.map((binding) => binding.elementId)).toEqual(['el-a', 'el-b']);
    expect(snapshot.bindingByNodeId.get(id('n1'))?.elementId).toBe('el-a');
    expectSameDefinition(ana, beto);
  });

  it('(10) lo remoto nunca entra en las historias', () => {
    const { ana, beto } = twoUsers();
    ana.addNode(newNode('nuevo'));
    ana.convertElement({ elementId: 'el-1', node: newNode('convertido') }, 'board');
    ana.setParameter(id('n1'), 'subject', 'Hola');
    sync(ana, beto);

    expect(beto.getSnapshot().definition.nodes).toHaveLength(4);
    expect(beto.getSnapshot().history).toEqual({
      flowEditor: { canUndo: false, canRedo: false },
      board: { canUndo: false, canRedo: false },
    });
    expect(beto.undo('flowEditor')).toBe(false);
    expect(beto.undo('board')).toBe(false);

    // Deshacer lo propio no deshace lo del otro.
    beto.setParameter(id('n2'), 'subject', 'De Beto');
    expect(beto.undo()).toBe(true);
    expect(beto.getNode(id('n1'))?.parameters.subject).toBe('Hola');
    expect(beto.getSnapshot().definition.nodes).toHaveLength(4);
  });
});
