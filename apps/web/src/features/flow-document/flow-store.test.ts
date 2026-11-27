import {
  FLOW_SCHEMA_VERSION,
  MAX_BINDING_NODES,
  MAX_JSON_DEPTH,
  MAX_FLOW_NODES,
  MAX_NODE_PARAMETERS_JSON_LENGTH,
  bindingIdSchema,
  nodeIdSchema,
  processIdSchema,
  type FlowNode,
  type JsonValue,
  type NodeId,
} from '@nodeinfinite/contracts';
import { getFlowRoots } from '@nodeinfinite/flow-document';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import type { UndoStackEvent } from '../../shared/undo';
import { FlowStore, type NewNode } from './flow-store';
import { createTestFlowStore, seedFlow } from './testing';

const id = (value: string): NodeId => nodeIdSchema.parse(value);
const bindingId = (value: string) => bindingIdSchema.parse(value);

function newNode(key: string, overrides: Partial<NewNode> = {}): NewNode {
  return {
    key,
    type: 'core.sendEmail',
    typeVersion: 1,
    label: `Nodo ${key}`,
    parameters: {},
    position: { x: 0, y: 0 },
    ...overrides,
  };
}

function seededNode(nodeId: string, key: string, overrides: Partial<FlowNode> = {}): FlowNode {
  return { ...newNode(key), id: id(nodeId), ...overrides };
}

/** `depth` listas una dentro de otra, con un número en el fondo. */
function nestedLists(depth: number): JsonValue {
  let value: JsonValue = 1;
  for (let level = 0; level < depth; level += 1) value = [value];
  return value;
}

function added(store: FlowStore, key: string, overrides?: Partial<NewNode>): NodeId {
  const result = store.addNode(newNode(key, overrides));
  if (!result.ok) throw new Error(`addNode: ${result.error.code}`);
  return result.value.nodeId;
}

describe('FlowStore · escritura e invariantes', () => {
  it('agrega un nodo con id secuencial y, con connectFrom, su conexión hacia "main"', () => {
    const store = createTestFlowStore();
    const first = added(store, 'recibir_turno');
    const second = store.addNode(newNode('confirmar'), { connectFrom: { nodeId: first, port: 'main' } });

    expect(first).toBe('n1');
    expect(second).toEqual({ ok: true, value: { nodeId: 'n2', edgeId: 'e1' } });
    expect(store.getSnapshot().definition.edges).toEqual([
      { id: 'e1', source: { nodeId: 'n1', port: 'main' }, target: { nodeId: 'n2', port: 'main' } },
    ]);
    expect(store.getNode(first)?.label).toBe('Nodo recibir_turno');
  });

  it('rechaza claves tomadas, lazos, conexiones repetidas y nodos que no existen', () => {
    const store = createTestFlowStore();
    const a = added(store, 'a');
    const b = added(store, 'b');

    expect(store.addNode(newNode('a'))).toEqual({ ok: false, error: { code: 'KEY_TAKEN', key: 'a' } });
    expect(store.connect({ nodeId: a, port: 'main' }, { nodeId: a, port: 'main' })).toEqual({
      ok: false,
      error: { code: 'EDGE_SELF' },
    });
    expect(store.connect({ nodeId: a, port: 'main' }, { nodeId: b, port: 'main' }).ok).toBe(true);
    expect(store.connect({ nodeId: a, port: 'main' }, { nodeId: b, port: 'main' })).toEqual({
      ok: false,
      error: { code: 'EDGE_DUPLICATE' },
    });
    expect(store.connect({ nodeId: a, port: 'main' }, { nodeId: id('zz'), port: 'main' })).toEqual({
      ok: false,
      error: { code: 'NODE_NOT_FOUND', nodeId: 'zz' },
    });
    expect(store.setNodeLabel(id('zz'), 'x')).toEqual({
      ok: false,
      error: { code: 'NODE_NOT_FOUND', nodeId: 'zz' },
    });
    expect(store.applyNodeKeyRename({ nodeId: b, newKey: 'a', parameterUpdates: [] })).toEqual({
      ok: false,
      error: { code: 'KEY_TAKEN', key: 'a' },
    });
  });

  it('aplica los límites del documento', () => {
    const store = createTestFlowStore();
    seedFlow(store, {
      nodes: Array.from({ length: MAX_FLOW_NODES }, (_, index) => seededNode(`s${index}`, `k${index}`)),
    });
    expect(store.addNode(newNode('uno_mas'))).toEqual({
      ok: false,
      error: { code: 'LIMIT_EXCEEDED', limit: 'nodes' },
    });

    const small = createTestFlowStore();
    const nodeId = added(small, 'a');
    const huge = 'x'.repeat(MAX_NODE_PARAMETERS_JSON_LENGTH);
    expect(small.setParameter(nodeId, 'body', huge)).toEqual({
      ok: false,
      error: { code: 'LIMIT_EXCEEDED', limit: 'parameters' },
    });
    expect(small.addNode(newNode('b', { parameters: { body: huge } }))).toEqual({
      ok: false,
      error: { code: 'LIMIT_EXCEEDED', limit: 'parameters' },
    });

    const many = Array.from({ length: MAX_BINDING_NODES + 1 }, (_, index) => id(`m${index}`));
    expect(small.bindElement('el-1', many)).toEqual({
      ok: false,
      error: { code: 'LIMIT_EXCEEDED', limit: 'bindingNodes' },
    });
  });

  it('rechaza, sin tocar el documento, un objeto con la clave "constructor" (Yjs no lo puede guardar)', () => {
    const store = createTestFlowStore();
    const nodeId = added(store, 'a');
    const revision = store.getSnapshot().revision;
    const value: JsonValue = JSON.parse('{"constructor":"x"}');

    expect(store.setParameter(nodeId, 'data', value)).toEqual({ ok: false, error: { code: 'INVALID_NODE' } });
    expect(store.addNode(newNode('b', { parameters: { data: value } }))).toEqual({
      ok: false,
      error: { code: 'INVALID_NODE' },
    });
    expect(store.getSnapshot().revision).toBe(revision);
    // Anidado no hay problema.
    expect(store.setParameter(nodeId, 'data', { inner: value }).ok).toBe(true);
    expect(store.getNode(nodeId)?.parameters.data).toEqual({ inner: { constructor: 'x' } });
  });

  it('recorta el label a 120 y borra un parámetro con undefined', () => {
    const store = createTestFlowStore();
    const nodeId = added(store, 'a');
    store.setNodeLabel(nodeId, 'x'.repeat(200));
    expect(store.getNode(nodeId)?.label).toHaveLength(120);

    store.setParameter(nodeId, 'to', 'ana@example.com');
    store.setParameter(nodeId, 'to', undefined);
    expect(store.getNode(nodeId)?.parameters).toEqual({});
  });

  it('setParameter y setPolicy podan, en la misma transacción, las conexiones de los puertos quitados', () => {
    const store = createTestFlowStore();
    const sw = added(store, 'switch');
    const a = added(store, 'a');
    const b = added(store, 'b');
    store.connect({ nodeId: sw, port: 'case:1' }, { nodeId: a, port: 'main' });
    store.connect({ nodeId: sw, port: 'error' }, { nodeId: b, port: 'main' });
    let notifications = 0;
    store.subscribe(() => notifications++);

    expect(store.setParameter(sw, 'cases', [], { pruneOutputPorts: ['case:1'] })).toEqual({
      ok: true,
      value: { prunedEdges: 1 },
    });
    expect(notifications).toBe(1);
    expect(store.setPolicy(sw, { onError: 'fail' }, { pruneOutputPorts: ['error'] })).toEqual({
      ok: true,
      value: { prunedEdges: 1 },
    });
    expect(store.getSnapshot().definition.edges).toEqual([]);
    expect(store.getNode(sw)?.policy).toEqual({ onError: 'fail' });

    store.undo();
    expect(store.getSnapshot().definition.edges.map((edge) => edge.source.port)).toEqual(['error']);
  });

  it('removeNodes limpia sus conexiones y sus vínculos', () => {
    const store = createTestFlowStore();
    const a = added(store, 'a');
    const b = added(store, 'b');
    const c = added(store, 'c');
    store.connect({ nodeId: a, port: 'main' }, { nodeId: b, port: 'main' });
    store.connect({ nodeId: b, port: 'main' }, { nodeId: c, port: 'main' });
    store.bindElement('el-solo', [b]);
    store.bindElement('el-dos', [a, c]);

    const result = store.removeNodes([b, c]);

    expect(result).toEqual({ removedNodes: 2, removedEdges: 2, unboundElementIds: ['el-solo'] });
    const snapshot = store.getSnapshot();
    expect(snapshot.definition.nodes.map((node) => node.id)).toEqual([a]);
    expect(snapshot.definition.edges).toEqual([]);
    expect(snapshot.definition.bindings).toEqual([{ id: 'b2', elementId: 'el-dos', nodeIds: [a] }]);

    expect(store.undo()).toBe(true);
    expect(store.getSnapshot().definition.nodes).toHaveLength(3);
    expect(store.getSnapshot().bindingByElementId.get('el-solo')?.nodeIds).toEqual([b]);
  });

  it('vincular: un elemento tiene un vínculo y un nodo está en un solo vínculo', () => {
    const store = createTestFlowStore();
    const a = added(store, 'a');
    const b = added(store, 'b');
    expect(store.bindElement('el-1', [a, a])).toEqual({ ok: true, value: 'b1' });
    expect(store.getSnapshot().bindingByElementId.get('el-1')?.nodeIds).toEqual([a]);
    expect(store.bindElement('el-1', [b])).toEqual({
      ok: false,
      error: { code: 'ELEMENT_ALREADY_BOUND', elementId: 'el-1' },
    });
    expect(store.bindElement('el-2', [a])).toEqual({
      ok: false,
      error: { code: 'NODE_ALREADY_BOUND', nodeId: a },
    });
    expect(store.unbindElement('el-1')).toBe(true);
    expect(store.unbindElement('el-1')).toBe(false);
  });

  it('pruneBinding quita los nodos que ya no existen y borra el vínculo vacío', () => {
    const store = createTestFlowStore();
    seedFlow(store, {
      nodes: [seededNode('n1', 'a')],
      bindings: [
        { id: bindingId('b1'), elementId: 'el-1', nodeIds: [id('n1'), id('gone')] },
        { id: bindingId('b2'), elementId: 'el-2', nodeIds: [id('gone')] },
      ],
    });
    expect(store.pruneBinding('el-1')).toBe(true);
    expect(store.getSnapshot().bindingByElementId.get('el-1')?.nodeIds).toEqual(['n1']);
    expect(store.pruneBinding('el-1')).toBe(false);
    expect(store.pruneBinding('el-2')).toBe(true);
    expect(store.getSnapshot().bindingByElementId.has('el-2')).toBe(false);
  });
});

describe('FlowStore · historias de deshacer', () => {
  it('convertElement es atómico: un undo("board") quita el nodo y el vínculo', () => {
    const store = createTestFlowStore();
    const result = store.convertElement({ elementId: 'el-1', node: newNode('confirmar') }, 'board');
    expect(result).toEqual({ ok: true, value: { nodeId: 'n1', bindingId: 'b1' } });
    expect(store.getSnapshot().bindingByNodeId.get(id('n1'))?.elementId).toBe('el-1');
    expect(store.getSnapshot().history.board.canUndo).toBe(true);
    expect(store.getSnapshot().history.flowEditor.canUndo).toBe(false);

    expect(store.undo('board')).toBe(true);
    const snapshot = store.getSnapshot();
    expect(snapshot.definition.nodes).toEqual([]);
    expect(snapshot.definition.bindings).toEqual([]);
    expect(snapshot.history.board).toEqual({ canUndo: false, canRedo: true });

    expect(store.redo('board')).toBe(true);
    expect(store.getSnapshot().definition.nodes).toHaveLength(1);
    expect(store.getSnapshot().definition.bindings).toHaveLength(1);
    expect(store.convertElement({ elementId: 'el-1', node: newNode('otro') }, 'board')).toEqual({
      ok: false,
      error: { code: 'ELEMENT_ALREADY_BOUND', elementId: 'el-1' },
    });
  });

  it('las dos historias son independientes', () => {
    const store = createTestFlowStore();
    const fromEditor = added(store, 'editor');
    store.convertElement({ elementId: 'el-1', node: newNode('tablero') }, 'board');

    expect(store.undo('flowEditor')).toBe(true);
    expect(store.getNode(fromEditor)).toBeUndefined();
    expect(store.getSnapshot().definition.nodes.map((node) => node.key)).toEqual(['tablero']);
    expect(store.undo('flowEditor')).toBe(false);

    expect(store.undo('board')).toBe(true);
    expect(store.getSnapshot().definition.nodes).toEqual([]);
  });

  it('dos ediciones seguidas del mismo campo son un paso; dos acciones estructurales son dos', () => {
    const store = createTestFlowStore();
    const nodeId = added(store, 'a');
    store.clearHistory();

    store.setParameter(nodeId, 'subject', 'H');
    store.setParameter(nodeId, 'subject', 'Ho');
    store.setParameter(nodeId, 'subject', 'Hola');
    store.setNodeLabel(nodeId, 'Confirmar');
    store.setNodeLabel(nodeId, 'Confirmar turno');

    expect(store.undo()).toBe(true);
    expect(store.getNode(nodeId)?.label).toBe('Nodo a');
    expect(store.getNode(nodeId)?.parameters.subject).toBe('Hola');
    expect(store.undo()).toBe(true);
    expect(store.getNode(nodeId)?.parameters.subject).toBeUndefined();
    expect(store.undo()).toBe(false);

    store.moveNodes([{ id: nodeId, position: { x: 16, y: 0 } }]);
    store.moveNodes([{ id: nodeId, position: { x: 32, y: 0 } }]);
    store.undo();
    expect(store.getNode(nodeId)?.position).toEqual({ x: 16, y: 0 });
  });

  it('applyNodeKeyRename cambia la clave y los parámetros en un solo paso', () => {
    const store = createTestFlowStore();
    const source = added(store, 'recibir');
    const user = added(store, 'confirmar', {
      parameters: { to: { $expr: '{{ nodes.recibir.output.email }}' } },
    });
    store.clearHistory();

    expect(
      store.applyNodeKeyRename({
        nodeId: source,
        newKey: 'recibir_turno',
        parameterUpdates: [
          { nodeId: user, name: 'to', value: { $expr: '{{ nodes.recibir_turno.output.email }}' } },
        ],
      }),
    ).toEqual({ ok: true, value: undefined });
    expect(store.getNode(source)?.key).toBe('recibir_turno');
    expect(store.getSnapshot().nodeIdByKey.get('recibir_turno')).toBe(source);

    expect(store.undo()).toBe(true);
    expect(store.getNode(source)?.key).toBe('recibir');
    expect(store.getNode(user)?.parameters.to).toEqual({ $expr: '{{ nodes.recibir.output.email }}' });
    expect(store.undo()).toBe(false);
  });

  it('lo escrito con SYSTEM_ORIGIN o desde otro documento no entra en las historias', () => {
    const store = createTestFlowStore();
    seedFlow(store, { nodes: [seededNode('s1', 'a')] });
    const remote = new Y.Doc();
    Y.applyUpdate(remote, Y.encodeStateAsUpdate(store.doc));
    getFlowRoots(remote).edges.set('r1', {
      id: 'r1',
      source: { nodeId: 's1', port: 'main' },
      target: { nodeId: 's1', port: 'x' },
    });
    Y.applyUpdate(store.doc, Y.encodeStateAsUpdate(remote));

    expect(store.getSnapshot().definition.edges).toHaveLength(1);
    expect(store.getSnapshot().history).toEqual({
      flowEditor: { canUndo: false, canRedo: false },
      board: { canUndo: false, canRedo: false },
    });
  });

  it('undoTarget emite "added" solo con acciones nuevas de su superficie, y tiene el id del proceso', () => {
    const store = createTestFlowStore({ processId: 'p-1' });
    const target = store.undoTarget('board');
    const events: UndoStackEvent[] = [];
    target.onStackEvent((event) => events.push(event));
    expect(target.id).toBe('flow:p-1:board');

    added(store, 'editor');
    expect(events).toEqual([]);
    store.convertElement({ elementId: 'el-1', node: newNode('tablero') }, 'board');
    expect(events).toEqual(['added']);
    expect(target.undo()).toBe(true);
    expect(target.canRedo()).toBe(true);
    expect(target.redo()).toBe(true);
    expect(events).toEqual(['added']);
    store.clearHistory();
    expect(events).toEqual(['added', 'cleared']);
  });

  it('undoStep deshace el paso de una acción solo mientras sigue siendo el último', () => {
    const store = createTestFlowStore();
    const nodeId = added(store, 'a');
    const step = store.latestStep('flowEditor');
    expect(step).not.toBeNull();
    expect(store.latestStep('board')).toBeNull();

    // Agregar el nodo y después cambiarle el nombre: el «Deshacer» del alta no revierte el nombre.
    store.setNodeLabel(nodeId, 'Otro nombre');
    expect(store.isLatestStep(step)).toBe(false);
    expect(store.undoStep(step)).toBe(false);
    expect(store.getNode(nodeId)?.label).toBe('Otro nombre');

    // Con Ctrl+Z vuelve a ser el último: ahí sí.
    expect(store.undo()).toBe(true);
    expect(store.undoStep(step)).toBe(true);
    expect(store.getSnapshot().definition.nodes).toEqual([]);
    expect(store.undoStep(null)).toBe(false);
  });

  it('después de un Ctrl+Z, el «Deshacer» de una acción ya deshecha no deshace la anterior', () => {
    const store = createTestFlowStore();
    added(store, 'a');
    added(store, 'b');
    const stepB = store.latestStep('flowEditor');

    expect(store.undo()).toBe(true);
    expect(store.undoStep(stepB)).toBe(false);
    expect(store.getSnapshot().definition.nodes.map((node) => node.key)).toEqual(['a']);
  });

  it('extendStep suma cambios posteriores al mismo paso: un solo undo revierte todo', () => {
    const store = createTestFlowStore();
    const a = added(store, 'a');
    const converted = store.convertElement({ elementId: 'el-1', node: newNode('b') }, 'board');
    if (!converted.ok) throw new Error('convertElement');
    const step = store.latestStep('board');

    const connected = store.extendStep(step, () =>
      store.connect({ nodeId: a, port: 'main' }, { nodeId: converted.value.nodeId, port: 'main' }, 'board'),
    );
    expect(connected.ok).toBe(true);
    expect(store.isLatestStep(step)).toBe(true);

    expect(store.undoStep(step)).toBe(true);
    const snapshot = store.getSnapshot();
    expect(snapshot.definition.nodes.map((node) => node.key)).toEqual(['a']);
    expect(snapshot.definition.edges).toEqual([]);
    expect(snapshot.definition.bindings).toEqual([]);
    expect(snapshot.history.board.canUndo).toBe(false);

    // Lo que viene después del paso extendido es un paso aparte.
    expect(store.redo('board')).toBe(true);
    store.unbindElement('el-1', 'board');
    expect(store.undo('board')).toBe(true);
    expect(store.getSnapshot().definition.bindings).toHaveLength(1);
    expect(store.getSnapshot().definition.edges).toHaveLength(1);
  });

  it('extendStep con un paso que ya no es el último hace el cambio como un paso aparte', () => {
    const store = createTestFlowStore();
    const a = added(store, 'a');
    const step = store.latestStep('flowEditor');
    const b = added(store, 'b');

    const connected = store.extendStep(step, () =>
      store.connect({ nodeId: a, port: 'main' }, { nodeId: b, port: 'main' }),
    );
    expect(connected.ok).toBe(true);
    expect(store.undo()).toBe(true);
    expect(store.getSnapshot().definition.edges).toEqual([]);
    expect(store.getSnapshot().definition.nodes).toHaveLength(2);
  });

  it('initialize escribe meta si falta y limpia las historias', () => {
    const store = createTestFlowStore({ processId: 'p-1' });
    added(store, 'a');
    store.initialize();
    expect(getFlowRoots(store.doc).meta.toJSON()).toEqual({
      schemaVersion: FLOW_SCHEMA_VERSION,
      processId: 'p-1',
    });
    expect(store.getSnapshot().history.flowEditor.canUndo).toBe(false);
  });
});

describe('FlowStore · snapshot', () => {
  it('reutiliza la identidad de lo que no cambió y avisa una vez por transacción', () => {
    const store = createTestFlowStore();
    const a = added(store, 'a');
    const b = added(store, 'b');
    store.connect({ nodeId: a, port: 'main' }, { nodeId: b, port: 'main' });
    const before = store.getSnapshot();
    let notifications = 0;
    store.subscribe(() => notifications++);

    store.setParameter(b, 'subject', 'Hola');

    const after = store.getSnapshot();
    expect(notifications).toBe(1);
    expect(after.revision).toBe(before.revision + 1);
    expect(after.nodesById.get(a)).toBe(before.nodesById.get(a));
    expect(after.nodesById.get(b)).not.toBe(before.nodesById.get(b));
    expect(after.definition.edges).toBe(before.definition.edges);
    expect(after.edgesById).toBe(before.edgesById);
    expect(after.definition.bindings).toBe(before.definition.bindings);
    expect(after.definition.settings).toBe(before.definition.settings);

    store.moveNodes([{ id: a, position: { x: 10, y: 20 } }]);
    expect(store.getSnapshot().nodesById.get(b)).toBe(after.nodesById.get(b));
  });

  it('una escritura que no cambia nada no avisa', () => {
    const store = createTestFlowStore();
    const a = added(store, 'a');
    store.setParameter(a, 'subject', 'Hola');
    const before = store.getSnapshot();
    store.setParameter(a, 'subject', 'Hola');
    store.setNodeLabel(a, 'Nodo a');
    store.setDisabled(a, false);
    expect(store.getSnapshot()).toBe(before);
  });

  it('ignora y cuenta lo inválido escrito desde afuera; ordena por id y resuelve claves repetidas', () => {
    const store = createTestFlowStore();
    seedFlow(store, { nodes: [seededNode('z9', 'dup'), seededNode('a1', 'dup')] });
    const roots = getFlowRoots(store.doc);
    store.doc.transact(() => {
      roots.nodes.set('roto', { id: 'roto' });
      roots.edges.set('e-roto', { id: 'otra-cosa' });
      roots.bindings.set('el-x', { id: 'b-x', elementId: 'el-y', nodeIds: ['a1'] });
      roots.settings.set('maxConcurrentExecutions', -3);
    });

    const snapshot = store.getSnapshot();
    expect(snapshot.definition.nodes.map((node) => node.id)).toEqual(['a1', 'z9']);
    expect(snapshot.nodeIdByKey.get('dup')).toBe('a1');
    expect(snapshot.definition.edges).toEqual([]);
    expect(snapshot.definition.bindings).toEqual([]);
    expect(snapshot.definition.settings).toEqual({});
    expect(snapshot.ignoredEntries).toBe(4);
  });

  it('un parámetro anidado de más, escrito desde afuera, se descarta y el snapshot sigue al día', () => {
    const store = createTestFlowStore();
    const nodeId = added(store, 'a');
    const nodeMap = getFlowRoots(store.doc).nodes.get(nodeId);
    const parametersMap = nodeMap instanceof Y.Map ? nodeMap.get('parameters') : undefined;
    if (!(parametersMap instanceof Y.Map)) throw new Error('el nodo no tiene mapa de parámetros');
    const deep = nestedLists(5_000);

    expect(() => store.doc.transact(() => parametersMap.set('deep', deep))).not.toThrow();
    expect(store.getNode(nodeId)?.parameters).toEqual({});
    expect(store.getSnapshot().ignoredEntries).toBe(1);

    store.setNodeLabel(nodeId, 'Otro nombre');
    expect(store.getNode(nodeId)?.label).toBe('Otro nombre');
    expect(store.setParameter(nodeId, 'deep', deep)).toEqual({ ok: false, error: { code: 'INVALID_NODE' } });
    expect(store.setParameter(nodeId, 'ok', nestedLists(MAX_JSON_DEPTH)).ok).toBe(true);
  });

  it('un bindingByNodeId repetido queda con el elementId menor', () => {
    const store = createTestFlowStore();
    seedFlow(store, {
      nodes: [seededNode('n1', 'a')],
      bindings: [
        { id: bindingId('b2'), elementId: 'el-b', nodeIds: [id('n1')] },
        { id: bindingId('b1'), elementId: 'el-a', nodeIds: [id('n1')] },
      ],
    });
    expect(store.getSnapshot().bindingByNodeId.get(id('n1'))?.elementId).toBe('el-a');
  });

  it('un documento de una versión más nueva queda en solo lectura y no se escribe nada', () => {
    const doc = new Y.Doc();
    getFlowRoots(doc).meta.set('schemaVersion', FLOW_SCHEMA_VERSION + 1);
    getFlowRoots(doc).meta.set('processId', 'p-1');
    const store = createTestFlowStore({ processId: 'p-1', doc });
    seedFlow(store, { nodes: [seededNode('n1', 'a')] });
    const before = Y.encodeStateAsUpdate(doc);
    const snapshot = store.getSnapshot();

    expect(snapshot.readOnly).toBe(true);
    expect(store.addNode(newNode('b'))).toEqual({ ok: false, error: { code: 'READ_ONLY' } });
    expect(store.setParameter(id('n1'), 'x', 1)).toEqual({ ok: false, error: { code: 'READ_ONLY' } });
    expect(store.convertElement({ elementId: 'el', node: newNode('c') }, 'board')).toEqual({
      ok: false,
      error: { code: 'READ_ONLY' },
    });
    expect(store.removeNodes([id('n1')])).toEqual({
      removedNodes: 0,
      removedEdges: 0,
      unboundElementIds: [],
    });
    expect(store.unbindElement('el')).toBe(false);
    store.moveNodes([{ id: id('n1'), position: { x: 1, y: 1 } }]);
    store.initialize();
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
  });

  it('un documento que ya tiene contenido se lee al crear el store', () => {
    const doc = new Y.Doc();
    const first = new FlowStore({ processId: processIdSchema.parse('p'), doc });
    seedFlow(first, { nodes: [seededNode('n1', 'a')] });
    const second = createTestFlowStore({ doc });
    expect(second.getSnapshot().definition.nodes).toHaveLength(1);
    first.destroy();
    second.destroy();
  });
});
