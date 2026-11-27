import {
  bindingIdSchema,
  edgeIdSchema,
  nodeIdSchema,
  processIdSchema,
  type BoardElement,
  type FlowNode,
} from '@nodeinfinite/contracts';
import { createFlowValidator } from '@nodeinfinite/flow-rules';
import { describe, expect, it } from 'vitest';

import { fixtureCatalogIndex } from '../../../test/fixtures/catalog';
import type { BoardSnapshot } from '../../board/model/board-store';
import { createTestFlowStore, seedFlow } from '../../flow-document/testing';
import { computePendingItems, pendingCount } from './pending-items';

const n = (id: string) => nodeIdSchema.parse(id);
const b = (id: string) => bindingIdSchema.parse(id);
const processId = processIdSchema.parse('frame-1');
const geometry = { x: 0, y: 0, width: 100, height: 80 };

function node(id: string): FlowNode {
  return {
    id: n(id),
    key: id,
    type: 'core.sendEmail',
    typeVersion: 1,
    label: id,
    parameters: {},
    position: { x: 0, y: 0 },
  };
}

function sticky(id: string, frameId: string, text: string, extra: Partial<BoardElement> = {}): BoardElement {
  return { id, kind: 'sticky', geometry, color: 'yellow', frameId, text, ...extra } as BoardElement;
}

function board(elements: readonly BoardElement[]): BoardSnapshot {
  return {
    elements,
    elementsById: new Map(elements.map((element) => [element.id, element])),
    connectors: [],
    canUndo: false,
    canRedo: false,
  };
}

describe('computePendingItems', () => {
  it('devuelve pedidos, vínculos huérfanos y pasos en construcción, en ese orden', () => {
    const requestedAt = '2026-11-26T12:00:00.000Z';
    const boardSnapshot = board([
      { id: 'frame-1', kind: 'frame', geometry, title: 'Turnos' },
      { id: 'frame-2', kind: 'frame', geometry, title: 'Otro' },
      sticky('asked', 'frame-1', 'Le confirmo el horario\nsegunda línea', {
        automationRequest: { note: 'Por WhatsApp', requestedAt },
      }),
      sticky('asked-bound', 'frame-1', 'Reviso la agenda', { automationRequest: { requestedAt } }),
      sticky('outside', 'frame-2', 'Afuera'),
      sticky('partial', 'frame-1', 'Faltan nodos'),
    ]);
    const store = createTestFlowStore({ processId });
    seedFlow(store, {
      nodes: [node('a'), node('b'), node('c'), node('d')],
      edges: [
        {
          id: edgeIdSchema.parse('e1'),
          source: { nodeId: n('a'), port: 'main' },
          target: { nodeId: n('b'), port: 'main' },
        },
      ],
      bindings: [
        { id: b('b1'), elementId: 'asked-bound', nodeIds: [n('a'), n('b')] },
        { id: b('b2'), elementId: 'gone', nodeIds: [n('c')] },
        { id: b('b3'), elementId: 'outside', nodeIds: [n('d')] },
        { id: b('b4'), elementId: 'frame-2', nodeIds: [n('c')] },
        { id: b('b5'), elementId: 'partial', nodeIds: [n('missing')] },
      ],
    });
    const flow = store.getSnapshot();
    const validation = createFlowValidator({ catalog: fixtureCatalogIndex, mode: 'draft' }).validate(
      flow.definition,
    );

    const items = computePendingItems({ board: boardSnapshot, flow, processId, validation });

    expect(items[0]).toEqual({
      kind: 'automationRequest',
      elementId: 'asked',
      label: 'Le confirmo el horario',
      note: 'Por WhatsApp',
      requestedAt,
    });
    const reasons = items.flatMap((item) =>
      item.kind === 'orphanBinding' ? [[item.elementId, item.reason]] : [],
    );
    expect(reasons).toEqual(
      expect.arrayContaining([
        ['gone', 'elementMissing'],
        ['outside', 'elementOutsideProcess'],
        ['frame-2', 'elementIsFrame'],
        ['partial', 'nodesMissing'],
      ]),
    );
    const step = items.find((item) => item.kind === 'stepInProgress');
    expect(step).toMatchObject({ elementId: 'asked-bound', label: 'Reviso la agenda', nodeIds: ['a', 'b'] });
    expect(step?.kind === 'stepInProgress' ? step.errorCount : 0).toBeGreaterThan(0);

    // Los grupos van en orden: pedidos, huérfanos y pasos.
    const order = items.map((item) => item.kind);
    expect(order.indexOf('stepInProgress')).toBe(order.length - 1);
    expect(order.lastIndexOf('automationRequest')).toBeLessThan(order.indexOf('orphanBinding'));
    // El pedido de un elemento ya vinculado no está pendiente.
    expect(items.some((item) => item.kind === 'automationRequest' && item.elementId === 'asked-bound')).toBe(
      false,
    );
    expect(pendingCount(items)).toBe(5);
  });
});
