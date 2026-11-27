import { edgeIdSchema, nodeIdSchema, type FlowNode } from '@nodeinfinite/contracts';
import { describe, expect, it, vi } from 'vitest';

import { fixtureCatalogIndex } from '../../../test/fixtures/catalog';
import { createTestFlowStore, seedFlow } from '../../flow-document/testing';
import {
  addNodeFromPalette,
  addNodeOfType,
  connectPorts,
  deleteWithUndo,
  describeCommandFailure,
} from './canvas-commands';
import { NODE_WIDTH } from './placement';

const n = (id: string) => nodeIdSchema.parse(id);
const e = (id: string) => edgeIdSchema.parse(id);

function node(id: string, type: string, x = 0, y = 0): FlowNode {
  return { id: n(id), key: id, type, typeVersion: 1, label: id, parameters: {}, position: { x, y } };
}

function typeOf(type: string) {
  const nodeType = fixtureCatalogIndex.latest(type);
  if (!nodeType) throw new Error(`falta ${type} en el catálogo de prueba`);
  return nodeType;
}

/** start → cond, cond (Sí) → wait. */
function seeded() {
  const store = createTestFlowStore();
  seedFlow(store, {
    nodes: [
      node('start', 'core.manualTrigger'),
      node('cond', 'core.condition', 400, 0),
      node('wait', 'core.wait', 800, 0),
    ],
    edges: [
      {
        id: e('e-a'),
        source: { nodeId: n('start'), port: 'main' },
        target: { nodeId: n('cond'), port: 'main' },
      },
      {
        id: e('e-b'),
        source: { nodeId: n('cond'), port: 'true' },
        target: { nodeId: n('wait'), port: 'main' },
      },
    ],
  });
  return store;
}

type ToastAction = { action: { label: string; onAction: () => void } };

describe('addNodeOfType', () => {
  it('crea el nodo en la grilla, con su clave', () => {
    const store = createTestFlowStore();
    const result = addNodeOfType(store, fixtureCatalogIndex, typeOf('core.sendEmail'), {
      position: { x: 13, y: 30 },
    });
    if (!result.ok) throw new Error(result.error);
    expect(result.value.edgeId).toBeNull();
    expect(store.getNode(result.value.nodeId)).toMatchObject({
      type: 'core.sendEmail',
      label: 'Enviar email',
      position: { x: 16, y: 32 },
    });
  });

  it('crea y conecta desde un puerto', () => {
    const store = seeded();
    const result = addNodeOfType(store, fixtureCatalogIndex, typeOf('core.sendEmail'), {
      position: { x: 800, y: 160 },
      connectFrom: { nodeId: n('cond'), port: 'false' },
    });
    if (!result.ok || result.value.edgeId === null) throw new Error('debía conectar');
    expect(store.getSnapshot().edgesById.get(result.value.edgeId)).toMatchObject({
      source: { nodeId: 'cond', port: 'false' },
      target: { nodeId: result.value.nodeId, port: 'main' },
    });
  });

  it('rechaza conectar hacia un disparador o desde una salida que no existe, sin crear nada', () => {
    const store = seeded();
    const before = store.getSnapshot().definition.nodes.length;
    const intoTrigger = addNodeOfType(store, fixtureCatalogIndex, typeOf('core.manualTrigger'), {
      position: { x: 0, y: 0 },
      connectFrom: { nodeId: n('wait'), port: 'main' },
    });
    expect(intoTrigger).toEqual({ ok: false, error: 'TARGET_IS_TRIGGER' });
    const unknownPort = addNodeOfType(store, fixtureCatalogIndex, typeOf('core.sendEmail'), {
      position: { x: 0, y: 0 },
      connectFrom: { nodeId: n('cond'), port: 'maybe' },
    });
    expect(unknownPort).toEqual({ ok: false, error: 'UNKNOWN_SOURCE_PORT' });
    expect(store.getSnapshot().definition.nodes).toHaveLength(before);
  });
});

describe('connectPorts', () => {
  it('conecta dos puertos válidos', () => {
    const store = seeded();
    const result = connectPorts(
      store,
      fixtureCatalogIndex,
      { nodeId: n('cond'), port: 'false' },
      { nodeId: n('wait'), port: 'main' },
    );
    expect(result.ok).toBe(true);
    expect(store.getSnapshot().definition.edges).toHaveLength(3);
  });

  it('rechaza un ciclo con su motivo y no toca el flujo', () => {
    const store = seeded();
    const result = connectPorts(
      store,
      fixtureCatalogIndex,
      { nodeId: n('wait'), port: 'main' },
      { nodeId: n('cond'), port: 'main' },
    );
    expect(result).toEqual({ ok: false, error: 'WOULD_CREATE_CYCLE' });
    expect(store.getSnapshot().definition.edges).toHaveLength(2);
    expect(describeCommandFailure('WOULD_CREATE_CYCLE')).toBe(
      'Esa conexión formaría un ciclo: los flujos no vuelven atrás.',
    );
  });
});

describe('addNodeFromPalette', () => {
  const context = { selectedNodeIds: [], viewCenter: { x: 0, y: 600 } };

  it('en modo «después de» lo ubica a la derecha de la salida y lo conecta', () => {
    const store = seeded();
    const result = addNodeFromPalette(
      store,
      fixtureCatalogIndex,
      typeOf('core.sendEmail'),
      { kind: 'after', source: { nodeId: n('cond'), port: 'false' } },
      context,
    );
    if (!result.ok) throw new Error(result.error);
    expect(store.getNode(result.value.nodeId)?.position.x).toBeGreaterThanOrEqual(400 + NODE_WIDTH);
    expect(result.value.edgeId).not.toBeNull();
  });

  it('con un único nodo seleccionado de una sola salida, conecta desde esa salida', () => {
    const store = seeded();
    const result = addNodeFromPalette(
      store,
      fixtureCatalogIndex,
      typeOf('core.sendEmail'),
      { kind: 'add' },
      {
        ...context,
        selectedNodeIds: [n('wait')],
      },
    );
    if (!result.ok || result.value.edgeId === null) throw new Error('debía conectar');
    expect(store.getSnapshot().edgesById.get(result.value.edgeId)?.source).toEqual({
      nodeId: 'wait',
      port: 'main',
    });
  });

  it('sin selección, lo ubica cerca del centro de la vista y sin conectar', () => {
    const store = seeded();
    const result = addNodeFromPalette(
      store,
      fixtureCatalogIndex,
      typeOf('core.sendEmail'),
      { kind: 'add' },
      context,
    );
    if (!result.ok) throw new Error(result.error);
    expect(result.value.edgeId).toBeNull();
    expect(store.getNode(result.value.nodeId)?.position.y).toBeGreaterThan(400);
  });
});

describe('deleteWithUndo', () => {
  it('borra con aviso y «Deshacer» restaura nodos y conexiones', () => {
    const store = seeded();
    const showToast = vi.fn();
    const removed = deleteWithUndo(store, { nodeIds: [n('cond')], edgeIds: [] }, showToast);
    expect(removed).toMatchObject({ removedNodes: 1, removedEdges: 2 });
    expect(store.getNode(n('cond'))).toBeUndefined();
    expect(showToast).toHaveBeenCalledWith(
      'Nodo «cond» eliminado',
      expect.objectContaining({ action: expect.anything() }),
    );

    const options = showToast.mock.calls[0]?.[1] as ToastAction;
    expect(options.action.label).toBe('Deshacer');
    options.action.onAction();
    expect(store.getNode(n('cond'))).toBeDefined();
    expect(store.getSnapshot().definition.edges).toHaveLength(2);
  });

  it('borra conexiones sueltas y deshace los dos pasos juntos', () => {
    const store = seeded();
    const showToast = vi.fn();
    deleteWithUndo(store, { nodeIds: [n('wait')], edgeIds: [e('e-a')] }, showToast);
    expect(store.getSnapshot().definition.edges).toHaveLength(0);
    (showToast.mock.calls[0]?.[1] as ToastAction).action.onAction();
    expect(store.getSnapshot().definition.edges).toHaveLength(2);
    expect(store.getNode(n('wait'))).toBeDefined();
  });

  it('el borrado es un solo paso: un Ctrl+Z lo revierte entero', () => {
    const store = seeded();
    deleteWithUndo(store, { nodeIds: [n('wait')], edgeIds: [e('e-a')] }, vi.fn());
    expect(store.undo()).toBe(true);
    expect(store.getSnapshot().definition.edges).toHaveLength(2);
    expect(store.getNode(n('wait'))).toBeDefined();
    expect(store.undo()).toBe(false);
  });

  it('si después hubo otro cambio, «Deshacer» no deshace ese cambio ni pasos anteriores, y lo avisa', () => {
    const store = seeded();
    const showToast = vi.fn();
    deleteWithUndo(store, { nodeIds: [n('cond')], edgeIds: [] }, showToast);
    const undo = (showToast.mock.calls[0]?.[1] as ToastAction).action;
    store.setNodeLabel(n('wait'), 'Esperar un rato');

    undo.onAction();
    expect(store.getNode(n('wait'))?.label).toBe('Esperar un rato');
    expect(store.getNode(n('cond'))).toBeUndefined();
    expect(showToast).toHaveBeenLastCalledWith('Ya hiciste otros cambios: usá Ctrl+Z para deshacer.', {
      tone: 'warning',
    });

    // Ctrl+Z dos veces: el aviso ya no deshace nada (su paso está deshecho).
    store.undo();
    store.undo();
    expect(store.getNode(n('cond'))).toBeDefined();
    undo.onAction();
    expect(store.getNode(n('cond'))).toBeDefined();
  });

  it('sin nada para borrar no avisa', () => {
    const store = seeded();
    const showToast = vi.fn();
    deleteWithUndo(store, { nodeIds: [], edgeIds: [] }, showToast);
    expect(showToast).not.toHaveBeenCalled();
  });
});
