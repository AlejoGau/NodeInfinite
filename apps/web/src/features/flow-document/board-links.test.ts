import {
  bindingIdSchema,
  nodeIdSchema,
  processIdSchema,
  type BoardElement,
  type FlowNode,
} from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';

import { BoardStore } from '../board/model/board-store';
import { bindingLabels, elementLabel, processElements, processSteps } from './board-links';
import { createTestFlowStore, seedFlow } from './testing';

const processId = processIdSchema.parse('f1');
const geometry = { x: 0, y: 0, width: 200, height: 120 };

function board() {
  const store = new BoardStore();
  const elements: BoardElement[] = [
    { id: 'f1', kind: 'frame', title: '  Turnos  ', geometry },
    { id: 'f2', kind: 'frame', title: '   ', geometry },
    {
      id: 'a',
      kind: 'sticky',
      color: 'yellow',
      text: 'Recibo el pedido\ncon detalles',
      geometry,
      frameId: 'f1',
    },
    { id: 'b', kind: 'shape', variant: 'diamond', text: '¿Hay lugar?', geometry, frameId: 'f1' },
    { id: 'c', kind: 'text', text: 'Nota suelta del proceso', geometry, frameId: 'f1' },
    { id: 'd', kind: 'sticky', color: 'green', text: 'Otro proceso', geometry, frameId: 'f2' },
    { id: 'e', kind: 'sticky', color: 'green', text: 'x'.repeat(100), geometry },
  ];
  store.addElements(elements, [{ from: 'a', to: 'b' }]);
  return store.getSnapshot();
}

describe('board-links', () => {
  it('processElements da el contenido del marco', () => {
    expect(processElements(board(), processId).map((element) => element.id)).toEqual(['a', 'b', 'c']);
  });

  it('elementLabel: primera línea recortada a 80; marcos con su título o «Proceso sin nombre»', () => {
    const snapshot = board();
    const label = (id: string) => {
      const element = snapshot.elementsById.get(id);
      if (!element) throw new Error(id);
      return elementLabel(element);
    };
    expect(label('a')).toBe('Recibo el pedido');
    expect(label('e')).toHaveLength(80);
    expect(label('f1')).toBe('Turnos');
    expect(label('f2')).toBe('Proceso sin nombre');
  });

  it('processSteps: los que tienen un conector o están vinculados', () => {
    const snapshot = board();
    expect(processSteps(snapshot, processId, new Set()).map((element) => element.id)).toEqual(['a', 'b']);
    expect(processSteps(snapshot, processId, new Set(['c'])).map((element) => element.id)).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it('bindingLabels da el label del elemento de cada nodo vinculado', () => {
    const flow = createTestFlowStore();
    const node = (id: string): FlowNode => ({
      id: nodeIdSchema.parse(id),
      key: id,
      type: 'core.sendEmail',
      typeVersion: 1,
      label: id,
      parameters: {},
      position: { x: 0, y: 0 },
    });
    seedFlow(flow, {
      nodes: [node('n1'), node('n2'), node('n3')],
      bindings: [
        {
          id: bindingIdSchema.parse('b1'),
          elementId: 'a',
          nodeIds: [nodeIdSchema.parse('n1'), nodeIdSchema.parse('n2')],
        },
        { id: bindingIdSchema.parse('b2'), elementId: 'borrado', nodeIds: [nodeIdSchema.parse('n3')] },
      ],
    });
    expect(bindingLabels(board(), flow.getSnapshot())).toEqual(
      new Map([
        ['n1', 'Recibo el pedido'],
        ['n2', 'Recibo el pedido'],
      ]),
    );
  });
});
