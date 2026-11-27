import { processIdSchema, type BoardElement } from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';

import type { BoardSnapshot } from '../../board/model/board-store';
import { buildBoardContext } from './board-context';

function board(elements: readonly BoardElement[]): BoardSnapshot {
  return {
    elements,
    elementsById: new Map(elements.map((element) => [element.id, element])),
    connectors: [],
    canUndo: false,
    canRedo: false,
  };
}

const geometry = { x: 0, y: 0, width: 100, height: 80 };

describe('buildBoardContext', () => {
  it('lleva la clase y el marco de cada elemento; un marco no tiene marco', () => {
    const processId = processIdSchema.parse('frame-1');
    const context = buildBoardContext(
      board([
        { id: 'frame-1', kind: 'frame', geometry, title: 'Turnos' },
        {
          id: 'sticky-1',
          kind: 'sticky',
          geometry,
          text: 'Reviso la agenda',
          color: 'yellow',
          frameId: 'frame-1',
        },
        { id: 'text-1', kind: 'text', geometry, text: 'Suelto' },
      ]),
      processId,
    );
    expect(context.processId).toBe(processId);
    expect(context.elements.get('frame-1')).toEqual({ kind: 'frame', frameId: null });
    expect(context.elements.get('sticky-1')).toEqual({ kind: 'sticky', frameId: 'frame-1' });
    expect(context.elements.get('text-1')).toEqual({ kind: 'text', frameId: null });
  });
});
