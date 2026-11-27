import { edgeIdSchema, nodeIdSchema, type FlowEdge, type FlowNode, type JsonValue } from '@nodeinfinite/contracts';
import { resolvePorts } from '@nodeinfinite/flow-rules';
import { describe, expect, it } from 'vitest';

import { fixtureCatalogIndex } from '../../../test/fixtures/catalog';
import { createTestFlowStore, seedFlow } from '../../flow-document/testing';
import {
  connectSuggested,
  moveNodeTo,
  previewKeyRename,
  renameKey,
  snapPosition,
  updateParameter,
  updatePolicy,
} from './inspector-commands';

const id = (value: string) => nodeIdSchema.parse(value);

function flowNode(nodeId: string, key: string, type: string, parameters: Record<string, JsonValue> = {}): FlowNode {
  return { id: id(nodeId), key, type, typeVersion: 1, label: key, parameters, position: { x: 0, y: 0 } };
}

function edge(edgeId: string, from: string, port: string, to: string): FlowEdge {
  return {
    id: edgeIdSchema.parse(edgeId),
    source: { nodeId: id(from), port },
    target: { nodeId: id(to), port: 'main' },
  };
}

const CASES = [
  { id: 'c1', label: '', equals: 'a' },
  { id: 'c2', label: '', equals: 'b' },
];

function seeded() {
  const store = createTestFlowStore();
  seedFlow(store, {
    nodes: [
      flowNode('s', 'elegir', 'core.switch', { value: { $expr: '{{ 1 }}' }, cases: CASES }),
      flowNode('m1', 'mail_uno', 'core.sendEmail', { to: { $expr: '{{ nodes.elegir.output.value }}' } }),
      flowNode('m2', 'mail_dos', 'core.sendEmail'),
    ],
    edges: [edge('e1', 's', 'case:c1', 'm1'), edge('e2', 's', 'case:c2', 'm2'), edge('e3', 'm1', 'main', 'm2')],
  });
  return store;
}

function outputsOf(store: ReturnType<typeof createTestFlowStore>, nodeId: string): readonly string[] {
  const node = store.getNode(id(nodeId));
  const nodeType = node && fixtureCatalogIndex.getNodeType(node.type, node.typeVersion);
  if (!node || !nodeType) throw new Error('falta el nodo');
  return resolvePorts(nodeType, node).outputs.map((port) => port.name);
}

describe('updateParameter', () => {
  it('quitar un caso conectado poda su conexión en un solo paso de deshacer', () => {
    const store = seeded();
    const result = updateParameter(store, fixtureCatalogIndex, id('s'), 'cases', [CASES[0] ?? {}]);
    expect(result).toEqual({
      ok: true,
      value: { prunedEdges: 1, removedPorts: [{ name: 'case:c2', label: 'Caso 2', origin: 'dynamic' }] },
    });
    expect(store.getSnapshot().edgesById.has(edgeIdSchema.parse('e2'))).toBe(false);
    expect(outputsOf(store, 's')).toEqual(['case:c1', 'fallback']);

    expect(store.undo('flowEditor')).toBe(true);
    expect(store.getSnapshot().edgesById.has(edgeIdSchema.parse('e2'))).toBe(true);
    expect(store.getNode(id('s'))?.parameters.cases).toEqual(CASES);
  });

  it('un cambio que no quita salidas no poda nada', () => {
    const store = seeded();
    const result = updateParameter(store, fixtureCatalogIndex, id('s'), 'cases', [
      ...CASES,
      { id: 'c3', label: 'Otro', equals: 'c' },
    ]);
    expect(result).toEqual({ ok: true, value: { prunedEdges: 0, removedPorts: [] } });
    expect(outputsOf(store, 's')).toEqual(['case:c1', 'case:c2', 'case:c3', 'fallback']);
  });

  it('undefined borra el parámetro', () => {
    const store = seeded();
    updateParameter(store, fixtureCatalogIndex, id('m1'), 'to', undefined);
    expect(store.getNode(id('m1'))?.parameters).toEqual({});
  });

  it('el documento rechaza un objeto con clave propia «constructor»', () => {
    const store = seeded();
    const value: JsonValue = JSON.parse('{"constructor": 1}') as JsonValue;
    const result = updateParameter(store, fixtureCatalogIndex, id('m1'), 'to', value);
    expect(result).toEqual({ ok: false, error: { code: 'INVALID_NODE' } });
  });
});

describe('updatePolicy', () => {
  it('continue agrega la salida error; volver a fail poda su conexión', () => {
    const store = seeded();
    updatePolicy(store, fixtureCatalogIndex, id('m1'), { onError: 'continue' });
    expect(outputsOf(store, 'm1')).toEqual(['main', 'error']);
    const connected = store.connect({ nodeId: id('m1'), port: 'error' }, { nodeId: id('s'), port: 'main' });
    expect(connected.ok).toBe(true);
    const edgesBefore = store.getSnapshot().edgesById.size;

    const result = updatePolicy(store, fixtureCatalogIndex, id('m1'), { onError: 'fail' });
    expect(result.ok && result.value.prunedEdges).toBe(1);
    expect(result.ok && result.value.removedPorts.map((port) => port.name)).toEqual(['error']);
    expect(store.getSnapshot().edgesById.size).toBe(edgesBefore - 1);
    expect(outputsOf(store, 'm1')).toEqual(['main']);

    store.undo('flowEditor');
    expect(store.getSnapshot().edgesById.size).toBe(edgesBefore);
  });
});

describe('claves', () => {
  it('previewKeyRename no escribe y renameKey actualiza las referencias', () => {
    const store = seeded();
    const preview = previewKeyRename(store.getSnapshot().definition, id('s'), 'decidir');
    expect(preview.ok && [preview.value.replacedReferences, preview.value.affectedNodes]).toEqual([1, 1]);
    expect(store.getNode(id('s'))?.key).toBe('elegir');

    const renamed = renameKey(store, id('s'), 'decidir');
    expect(renamed.ok).toBe(true);
    expect(store.getNode(id('m1'))?.parameters.to).toEqual({ $expr: '{{ nodes.decidir.output.value }}' });
  });

  it('una clave inválida o tomada no se aplica', () => {
    const store = seeded();
    expect(renameKey(store, id('s'), 'Mal Clave')).toEqual({ ok: false, error: { code: 'KEY_INVALID' } });
    expect(renameKey(store, id('s'), 'mail_uno')).toEqual({ ok: false, error: { code: 'KEY_TAKEN', nodeId: id('m1') } });
  });
});

describe('conexiones sugeridas y posición', () => {
  it('connectSuggested revisa las reglas antes de conectar', () => {
    const store = seeded();
    const cycle = connectSuggested(store, fixtureCatalogIndex, {
      source: { nodeId: id('m2'), port: 'main' },
      target: { nodeId: id('s'), port: 'main' },
    });
    expect(cycle).toEqual({ ok: false, error: 'WOULD_CREATE_CYCLE' });
    const fine = connectSuggested(store, fixtureCatalogIndex, {
      source: { nodeId: id('s'), port: 'fallback' },
      target: { nodeId: id('m2'), port: 'main' },
    });
    expect(fine).toEqual({ ok: true, value: undefined });
  });

  it('la posición se alinea a 16', () => {
    expect(snapPosition({ x: 37, y: -9 })).toEqual({ x: 32, y: -16 });
    const store = seeded();
    moveNodeTo(store, id('m2'), { x: 100, y: 7 });
    expect(store.getNode(id('m2'))?.position).toEqual({ x: 96, y: 0 });
  });
});
