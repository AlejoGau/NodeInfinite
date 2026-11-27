import {
  MAX_JSON_DEPTH,
  type BindingId,
  type EdgeId,
  type FlowEdge,
  type FlowNode,
  type JsonValue,
  type NodeId,
  type ProcessId,
} from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { getFlowRoots } from './layout';
import { readBinding, readEdge, readFlowDocument, readMeta, readNode, readSettings } from './read';
import { ensureMeta, writeBinding, writeEdge, writeNode } from './write';

const PROCESS_ID = 'frame-1' as ProcessId;

function node(id: string, overrides: Partial<FlowNode> = {}): FlowNode {
  return {
    id: id as NodeId,
    key: `paso_${id}`,
    type: 'core.sendEmail',
    typeVersion: 1,
    label: `Paso ${id}`,
    parameters: { subject: 'Hola' },
    position: { x: 0, y: 0 },
    ...overrides,
  };
}

function edge(id: string, from: string, to: string): FlowEdge {
  return {
    id: id as EdgeId,
    source: { nodeId: from as NodeId, port: 'main' },
    target: { nodeId: to as NodeId, port: 'main' },
  };
}

/** Un Y.Map de nodo armado a mano, como lo dejaría un cliente con errores. */
function rawNodeMap(
  doc: Y.Doc,
  key: string,
  fields: Record<string, unknown>,
  parameters?: Record<string, unknown>,
) {
  const nodeMap = new Y.Map<unknown>();
  doc.transact(() => {
    getFlowRoots(doc).nodes.set(key, nodeMap);
    for (const [field, value] of Object.entries(fields)) nodeMap.set(field, value);
    if (parameters) {
      const parametersMap = new Y.Map<unknown>();
      nodeMap.set('parameters', parametersMap);
      for (const [name, value] of Object.entries(parameters)) parametersMap.set(name, value);
    }
  });
  return nodeMap;
}

const validFields = {
  id: 'n1',
  key: 'paso',
  type: 'core.wait',
  typeVersion: 1,
  label: 'Esperar',
  position: { x: 1, y: 2 },
};

describe('readFlowDocument', () => {
  it('un documento vacío da una definición vacía y sin meta', () => {
    const read = readFlowDocument(new Y.Doc());
    expect(read).toEqual({
      meta: null,
      definition: { schemaVersion: 1, nodes: [], edges: [], bindings: [], settings: {} },
      ignoredEntries: 0,
      isNewerSchema: false,
    });
  });

  it('nunca escribe al leer', () => {
    const doc = new Y.Doc();
    doc.transact(() => writeNode(getFlowRoots(doc), node('n1')));
    const updates: Uint8Array[] = [];
    doc.on('update', (update: Uint8Array) => updates.push(update));

    readFlowDocument(doc);
    readFlowDocument(new Y.Doc());

    expect(updates).toHaveLength(0);
  });

  it('ordena nodos y conexiones por id y vínculos por elementId', () => {
    const doc = new Y.Doc();
    doc.transact(() => {
      const roots = getFlowRoots(doc);
      for (const id of ['n3', 'n1', 'n2']) writeNode(roots, node(id));
      writeEdge(roots, edge('e2', 'n1', 'n2'));
      writeEdge(roots, edge('e1', 'n2', 'n3'));
      writeBinding(roots, { id: 'b1' as BindingId, elementId: 'el-b', nodeIds: ['n1' as NodeId] });
      writeBinding(roots, { id: 'b2' as BindingId, elementId: 'el-a', nodeIds: ['n2' as NodeId] });
    });

    const { definition } = readFlowDocument(doc);

    expect(definition.nodes.map((item) => item.id)).toEqual(['n1', 'n2', 'n3']);
    expect(definition.edges.map((item) => item.id)).toEqual(['e1', 'e2']);
    expect(definition.bindings.map((item) => item.elementId)).toEqual(['el-a', 'el-b']);
  });

  it('conserva las conexiones hacia nodos que no existen', () => {
    const doc = new Y.Doc();
    doc.transact(() => {
      const roots = getFlowRoots(doc);
      writeNode(roots, node('n1'));
      writeEdge(roots, edge('e1', 'n1', 'missing'));
    });

    const read = readFlowDocument(doc);

    expect(read.definition.edges).toEqual([edge('e1', 'n1', 'missing')]);
    expect(read.ignoredEntries).toBe(0);
  });

  it('ignora y cuenta las entradas que no cumplen la forma', () => {
    const doc = new Y.Doc();
    const roots = getFlowRoots(doc);
    doc.transact(() => {
      writeNode(roots, node('n1'));
      roots.nodes.set('n2', { id: 'n2' }); // no es un Y.Map
      roots.edges.set('e1', edge('e1', 'n1', 'n1'));
      roots.edges.set('e2', edge('other-id', 'n1', 'n1')); // clave distinta del id
      roots.edges.set('e3', { id: 'e3' });
      roots.bindings.set('el-1', { id: 'b1', elementId: 'el-2', nodeIds: ['n1'] }); // clave distinta del elementId
      roots.settings.set('maxConcurrentExecutions', 0);
      roots.meta.set('schemaVersion', 'uno');
    });

    const read = readFlowDocument(doc);

    expect(read.definition.nodes.map((item) => item.id)).toEqual(['n1']);
    expect(read.definition.edges.map((item) => item.id)).toEqual(['e1']);
    expect(read.definition.bindings).toEqual([]);
    expect(read.definition.settings).toEqual({});
    expect(read.meta).toBeNull();
    expect(read.ignoredEntries).toBe(6);
  });

  it('suma los parámetros descartados a lo ignorado', () => {
    const doc = new Y.Doc();
    rawNodeMap(doc, 'n1', validFields, { amount: 3, broken: new Uint8Array([1]) });

    const read = readFlowDocument(doc);

    expect(read.definition.nodes[0]?.parameters).toEqual({ amount: 3 });
    expect(read.ignoredEntries).toBe(1);
  });

  it('lee la meta y marca una versión de esquema más nueva', () => {
    const doc = new Y.Doc();
    doc.transact(() => ensureMeta(getFlowRoots(doc), PROCESS_ID));
    expect(readFlowDocument(doc)).toMatchObject({
      meta: { schemaVersion: 1, processId: 'frame-1' },
      isNewerSchema: false,
    });

    doc.transact(() => getFlowRoots(doc).meta.set('schemaVersion', 2));
    expect(readFlowDocument(doc)).toMatchObject({ meta: { schemaVersion: 2 }, isNewerSchema: true });
  });

  it('devuelve copias: modificar lo leído no cambia el documento', () => {
    const doc = new Y.Doc();
    doc.transact(() => writeNode(getFlowRoots(doc), node('n1', { parameters: { list: [{ a: 1 }] } })));

    const first = readFlowDocument(doc).definition.nodes[0]!;
    first.position.x = 999;
    (first.parameters.list as { a: number }[])[0]!.a = 2;

    const second = readFlowDocument(doc).definition.nodes[0]!;
    expect(second.position.x).toBe(0);
    expect(second.parameters.list).toEqual([{ a: 1 }]);
  });
});

/** `depth` listas una dentro de otra, con un número en el fondo. */
function nestedLists(depth: number): JsonValue {
  let value: JsonValue = 1;
  for (let level = 0; level < depth; level += 1) value = [value];
  return value;
}

describe('readNode', () => {
  it('descarta y cuenta, sin lanzar, un parámetro anidado de más', () => {
    const doc = new Y.Doc();
    const nodeMap = rawNodeMap(doc, 'n1', validFields, {
      ok: nestedLists(MAX_JSON_DEPTH),
      deep: nestedLists(MAX_JSON_DEPTH + 1),
      veryDeep: nestedLists(5_000),
    });

    const read = readNode('n1', nodeMap);
    expect(read?.ignoredParameters).toBe(2);
    expect(Object.keys(read?.node.parameters ?? {})).toEqual(['ok']);
    expect(() => readFlowDocument(doc)).not.toThrow();
    expect(readFlowDocument(doc).ignoredEntries).toBe(2);
  });

  it('lee un nodo con todos sus campos', () => {
    const doc = new Y.Doc();
    const nodeMap = rawNodeMap(
      doc,
      'n1',
      {
        ...validFields,
        policy: { onError: 'continue' },
        credentials: { smtp: 'c1' },
        parentId: 'p',
        disabled: true,
      },
      { mode: 'duration' },
    );

    expect(readNode('n1', nodeMap)).toEqual({
      node: {
        ...validFields,
        policy: { onError: 'continue' },
        credentials: { smtp: 'c1' },
        parentId: 'p',
        disabled: true,
        parameters: { mode: 'duration' },
      },
      ignoredParameters: 0,
    });
  });

  it('exige que el id sea igual a la clave', () => {
    const doc = new Y.Doc();
    expect(readNode('otra', rawNodeMap(doc, 'n1', validFields, {}))).toBeNull();
  });

  it.each([
    ['un objeto plano', { ...validFields, parameters: {} }],
    ['un texto', 'n1'],
    ['undefined', undefined],
  ])('rechaza un valor que no es un Y.Map: %s', (_label, value) => {
    expect(readNode('n1', value)).toBeNull();
  });

  it('rechaza un nodo sin su Y.Map de parámetros', () => {
    const doc = new Y.Doc();
    expect(readNode('n1', rawNodeMap(doc, 'n1', validFields))).toBeNull();
  });

  it.each([
    ['una versión inválida', { typeVersion: 0 }],
    ['una posición sin y', { position: { x: 1 } }],
    ['una política inválida', { policy: { onError: 'ignore' } }],
    ['un label demasiado largo', { label: 'a'.repeat(121) }],
  ])('rechaza un nodo con %s', (_label, patch) => {
    const doc = new Y.Doc();
    expect(readNode('n1', rawNodeMap(doc, 'n1', { ...validFields, ...patch }, {}))).toBeNull();
  });

  it('acepta una clave vacía: la informa validateFlow', () => {
    const doc = new Y.Doc();
    expect(readNode('n1', rawNodeMap(doc, 'n1', { ...validFields, key: '' }, {}))?.node.key).toBe('');
  });

  it('descarta solo los parámetros que no son JSON, y los cuenta', () => {
    const doc = new Y.Doc();
    const nodeMap = rawNodeMap(doc, 'n1', validFields, {
      ok: { $expr: '{{ nodes.a.output }}' },
      binary: new Uint8Array([1, 2]),
      nested: new Y.Array(),
      [`a${'b'.repeat(64)}`]: 1,
    });

    expect(readNode('n1', nodeMap)).toEqual({
      node: { ...validFields, parameters: { ok: { $expr: '{{ nodes.a.output }}' } } },
      ignoredParameters: 3,
    });
  });

  it('un parámetro llamado __proto__ queda como propiedad propia', () => {
    const doc = new Y.Doc();
    const read = readNode('n1', rawNodeMap(doc, 'n1', validFields, { ['__proto__']: { polluted: true } }));
    expect(Object.hasOwn(read!.node.parameters, '__proto__')).toBe(true);
    expect(Object.getPrototypeOf(read!.node.parameters)).toBe(Object.prototype);
  });
});

describe('readEdge y readBinding', () => {
  it('readEdge exige id === clave y la forma completa', () => {
    expect(readEdge('e1', edge('e1', 'a', 'b'))).toEqual(edge('e1', 'a', 'b'));
    expect(readEdge('e2', edge('e1', 'a', 'b'))).toBeNull();
    expect(readEdge('e1', { id: 'e1', source: { nodeId: 'a' } })).toBeNull();
  });

  it('readBinding exige elementId === clave', () => {
    const binding = { id: 'b1', elementId: 'el-1', nodeIds: ['n1'] };
    expect(readBinding('el-1', binding)).toEqual(binding);
    expect(readBinding('b1', binding)).toBeNull();
    expect(readBinding('el-1', { ...binding, nodeIds: [] })).toBeNull();
  });
});

describe('readMeta y readSettings', () => {
  it('readMeta da null si falta un campo', () => {
    const doc = new Y.Doc();
    const { meta } = getFlowRoots(doc);
    doc.transact(() => meta.set('schemaVersion', 1));
    expect(readMeta(meta)).toBeNull();
  });

  it('readSettings omite lo inválido campo por campo e ignora las claves desconocidas', () => {
    const doc = new Y.Doc();
    const { settings } = getFlowRoots(doc);
    doc.transact(() => {
      settings.set('errorProcessId', 'frame-9');
      settings.set('maxConcurrentExecutions', 5000);
      settings.set('somethingNew', true);
    });

    expect(readSettings(settings)).toEqual({ errorProcessId: 'frame-9' });
  });
});
