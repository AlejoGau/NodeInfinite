import type { Binding, BindingId, EdgeId, FlowNode, NodeId, ProcessId } from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { flowDocumentName, getFlowRoots } from './layout';
import { readFlowDocument, readNode } from './read';
import {
  ensureMeta,
  getNodeMap,
  setNodeField,
  setNodeParameter,
  writeBinding,
  writeEdge,
  writeNode,
} from './write';

const fullNode: FlowNode = {
  id: 'n1' as NodeId,
  key: 'enviar_email',
  type: 'core.sendEmail',
  typeVersion: 1,
  label: 'Enviar email',
  parameters: {
    to: { $expr: '{{ nodes.recibir_turno.output.email }}' },
    subject: 'Tu turno',
    rules: [{ left: 1, operator: 'equals' }],
  },
  credentials: { smtp: 'cred-1' },
  policy: { retry: { maxAttempts: 3, backoff: 'exponential', initialDelayMs: 2000 }, onError: 'continue' },
  position: { x: 40, y: 80 },
  parentId: 'p1' as NodeId,
  disabled: false,
};

const minimalNode: FlowNode = {
  id: 'n2' as NodeId,
  key: 'esperar',
  type: 'core.wait',
  typeVersion: 1,
  label: 'Esperar',
  parameters: {},
  position: { x: 0, y: 0 },
};

function docWith(...nodes: FlowNode[]): Y.Doc {
  const doc = new Y.Doc();
  doc.transact(() => {
    for (const node of nodes) writeNode(getFlowRoots(doc), node);
  });
  return doc;
}

function nodeMapOf(doc: Y.Doc, id: string): Y.Map<unknown> {
  const nodeMap = getNodeMap(getFlowRoots(doc), id as NodeId);
  if (!nodeMap) throw new Error(`Falta el nodo ${id}`);
  return nodeMap;
}

describe('flowDocumentName', () => {
  it('sigue el formato process:<id>:flow', () => {
    expect(flowDocumentName('frame-1' as ProcessId)).toBe('process:frame-1:flow');
  });
});

describe('writeNode', () => {
  it('ida y vuelta: lo escrito se lee igual', () => {
    const doc = docWith(fullNode, minimalNode);
    const read = readFlowDocument(doc);
    expect(read.definition.nodes).toEqual([fullNode, minimalNode]);
    expect(read.ignoredEntries).toBe(0);
  });

  it('guarda un Y.Map por nodo y otro por sus parámetros', () => {
    const nodeMap = nodeMapOf(docWith(fullNode), 'n1');
    const parameters = nodeMap.get('parameters');
    expect(parameters).toBeInstanceOf(Y.Map);
    expect([...(parameters as Y.Map<unknown>).keys()].sort()).toEqual(['rules', 'subject', 'to']);
    expect(nodeMap.get('position')).toEqual({ x: 40, y: 80 });
  });

  it('no guarda los campos opcionales que faltan', () => {
    const nodeMap = nodeMapOf(docWith(minimalNode), 'n2');
    expect([...nodeMap.keys()].sort()).toEqual([
      'id',
      'key',
      'label',
      'parameters',
      'position',
      'type',
      'typeVersion',
    ]);
  });

  it('guarda copias: modificar el objeto después no cambia el documento', () => {
    const node = structuredClone(fullNode);
    const doc = docWith(node);
    node.position.x = 999;
    (node.parameters.rules as { left: number }[])[0]!.left = 2;

    const read = readNode('n1', nodeMapOf(doc, 'n1'));
    expect(read?.node.position.x).toBe(40);
    expect(read?.node.parameters.rules).toEqual([{ left: 1, operator: 'equals' }]);
  });

  it('reemplaza entero un nodo con el mismo id', () => {
    const doc = docWith(fullNode);
    doc.transact(() => writeNode(getFlowRoots(doc), { ...minimalNode, id: fullNode.id }));
    expect(readFlowDocument(doc).definition.nodes).toEqual([{ ...minimalNode, id: fullNode.id }]);
  });

  it('dentro de una transacción es un solo cambio', () => {
    const doc = new Y.Doc();
    const updates: Uint8Array[] = [];
    doc.on('update', (update: Uint8Array) => updates.push(update));
    doc.transact(() => writeNode(getFlowRoots(doc), fullNode));
    expect(updates).toHaveLength(1);
  });
});

describe('getNodeMap', () => {
  it('devuelve undefined si el nodo no existe o no es un Y.Map', () => {
    const doc = docWith(minimalNode);
    const roots = getFlowRoots(doc);
    doc.transact(() => roots.nodes.set('plain', { id: 'plain' }));
    expect(getNodeMap(roots, 'missing' as NodeId)).toBeUndefined();
    expect(getNodeMap(roots, 'plain' as NodeId)).toBeUndefined();
    expect(getNodeMap(roots, minimalNode.id)).toBeInstanceOf(Y.Map);
  });
});

describe('setNodeField', () => {
  it('cambia un campo y undefined lo borra', () => {
    const doc = docWith(fullNode);
    const nodeMap = nodeMapOf(doc, 'n1');
    doc.transact(() => {
      setNodeField(nodeMap, 'position', { x: 1, y: 2 });
      setNodeField(nodeMap, 'label', 'Avisar');
      setNodeField(nodeMap, 'policy', undefined);
      setNodeField(nodeMap, 'disabled', undefined);
    });

    const { policy: _policy, disabled: _disabled, ...rest } = fullNode;
    expect(readNode('n1', nodeMap)?.node).toEqual({ ...rest, position: { x: 1, y: 2 }, label: 'Avisar' });
    expect(nodeMap.has('policy')).toBe(false);
  });

  it('no guarda las claves undefined de un valor', () => {
    const doc = docWith(minimalNode);
    const nodeMap = nodeMapOf(doc, 'n2');
    doc.transact(() => setNodeField(nodeMap, 'policy', { onError: 'fail', timeoutMs: undefined }));
    expect(nodeMap.get('policy')).toEqual({ onError: 'fail' });
    expect(Object.keys(nodeMap.get('policy') as object)).toEqual(['onError']);
  });
});

describe('setNodeParameter', () => {
  it('cambia un parámetro y undefined lo borra', () => {
    const doc = docWith(fullNode);
    const nodeMap = nodeMapOf(doc, 'n1');
    doc.transact(() => {
      setNodeParameter(nodeMap, 'subject', { $expr: 'Turno de {{ nodes.a.output.nombre }}' });
      setNodeParameter(nodeMap, 'rules', undefined);
      setNodeParameter(nodeMap, 'body', 'Te esperamos');
    });

    expect(readNode('n1', nodeMap)?.node.parameters).toEqual({
      to: fullNode.parameters.to,
      subject: { $expr: 'Turno de {{ nodes.a.output.nombre }}' },
      body: 'Te esperamos',
    });
  });

  it('crea el Y.Map de parámetros si le falta al nodo', () => {
    const doc = new Y.Doc();
    const nodeMap = new Y.Map<unknown>();
    doc.transact(() => {
      getFlowRoots(doc).nodes.set('n2', nodeMap);
      for (const [field, value] of Object.entries(minimalNode))
        if (field !== 'parameters') nodeMap.set(field, value);
    });
    expect(readNode('n2', nodeMap)).toBeNull();

    doc.transact(() => setNodeParameter(nodeMap, 'mode', 'until'));

    expect(readNode('n2', nodeMap)?.node.parameters).toEqual({ mode: 'until' });
  });

  it('borrar un parámetro de un nodo sin Y.Map de parámetros no escribe nada', () => {
    const doc = new Y.Doc();
    const nodeMap = new Y.Map<unknown>();
    doc.transact(() => getFlowRoots(doc).nodes.set('n2', nodeMap));
    doc.transact(() => setNodeParameter(nodeMap, 'mode', undefined));
    expect(nodeMap.has('parameters')).toBe(false);
  });
});

describe('writeEdge y writeBinding', () => {
  it('writeEdge guarda la conexión con su id como clave', () => {
    const doc = new Y.Doc();
    const edge = {
      id: 'e1' as EdgeId,
      source: { nodeId: 'n1' as NodeId, port: 'true' },
      target: { nodeId: 'n2' as NodeId, port: 'main' },
    };
    doc.transact(() => writeEdge(getFlowRoots(doc), edge));
    expect(getFlowRoots(doc).edges.get('e1')).toEqual(edge);
    expect(readFlowDocument(doc).definition.edges).toEqual([edge]);
  });

  it('writeBinding usa el elementId como clave: otro vínculo del mismo elemento lo reemplaza', () => {
    const doc = new Y.Doc();
    const first: Binding = { id: 'b1' as BindingId, elementId: 'el-1', nodeIds: ['n1' as NodeId] };
    const second: Binding = { id: 'b2' as BindingId, elementId: 'el-1', nodeIds: ['n2' as NodeId] };
    doc.transact(() => {
      writeBinding(getFlowRoots(doc), first);
      writeBinding(getFlowRoots(doc), second);
    });
    expect([...getFlowRoots(doc).bindings.keys()]).toEqual(['el-1']);
    expect(readFlowDocument(doc).definition.bindings).toEqual([second]);
  });
});

describe('ensureMeta', () => {
  it('escribe la meta si falta y después no vuelve a escribir', () => {
    const doc = new Y.Doc();
    const roots = getFlowRoots(doc);
    expect(doc.transact(() => ensureMeta(roots, 'frame-1' as ProcessId))).toBe(true);
    expect(doc.transact(() => ensureMeta(roots, 'frame-1' as ProcessId))).toBe(false);
    expect(readFlowDocument(doc).meta).toEqual({ schemaVersion: 1, processId: 'frame-1' });
  });

  it('nunca pisa una versión de esquema que ya está', () => {
    const doc = new Y.Doc();
    const roots = getFlowRoots(doc);
    doc.transact(() => roots.meta.set('schemaVersion', 2));

    expect(doc.transact(() => ensureMeta(roots, 'frame-1' as ProcessId))).toBe(true);

    expect(readFlowDocument(doc)).toMatchObject({
      meta: { schemaVersion: 2, processId: 'frame-1' },
      isNewerSchema: true,
    });
  });
});
