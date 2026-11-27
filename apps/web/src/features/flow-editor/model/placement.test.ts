import { nodeIdSchema, type FlowNode } from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';

import {
  GRID,
  NODE_BASE_HEIGHT,
  NODE_WIDTH,
  placeAfter,
  placeForElement,
  placeNear,
  snapToGrid,
} from './placement';

function node(id: string, x: number, y: number): FlowNode {
  return {
    id: nodeIdSchema.parse(id),
    key: id,
    type: 'core.wait',
    typeVersion: 1,
    label: id,
    parameters: {},
    position: { x, y },
  };
}

function overlap(a: FlowNode['position'], b: FlowNode['position']): boolean {
  return Math.abs(a.x - b.x) < NODE_WIDTH && Math.abs(a.y - b.y) < NODE_BASE_HEIGHT;
}

describe('placement', () => {
  it('snapToGrid redondea a la celda de 16 px', () => {
    expect(snapToGrid({ x: 7, y: 9 })).toEqual({ x: 0, y: 16 });
    expect(snapToGrid({ x: -25, y: 40 })).toEqual({ x: -32, y: 48 });
  });

  it('placeAfter va a la derecha del origen, con y según la salida', () => {
    const source = node('a', 0, 0);
    const x = snapToGrid({ x: NODE_WIDTH + 96, y: 0 }).x;
    expect(placeAfter(source, 0, 2, [source])).toEqual({ x, y: 0 });
    expect(placeAfter(source, 1, 2, [source])).toEqual({ x, y: 128 });
  });

  it('placeAfter baja de a 128 px hasta no superponerse', () => {
    const source = node('a', 0, 0);
    const taken = [source, node('b', NODE_WIDTH + 96, 0), node('c', NODE_WIDTH + 100, 130)];
    const position = placeAfter(source, 0, 1, taken);
    expect(position).toEqual({ x: snapToGrid({ x: NODE_WIDTH + 96, y: 0 }).x, y: 256 });
    for (const other of taken) expect(overlap(position, other.position)).toBe(false);
  });

  it('placeNear centra el nodo y esquiva a los que ya están', () => {
    const free = placeNear({ x: 400, y: 300 }, []);
    expect(free).toEqual(snapToGrid({ x: 400 - NODE_WIDTH / 2, y: 300 - NODE_BASE_HEIGHT / 2 }));
    const moved = placeNear({ x: 400, y: 300 }, [node('a', free.x, free.y)]);
    expect(moved.y).toBeGreaterThan(free.y);
    expect(moved.x % GRID).toBe(0);
  });

  it('placeForElement escala la posición del elemento en su marco', () => {
    expect(placeForElement({ x: 160, y: 64, width: 100, height: 80 }, [])).toEqual({ x: 208, y: 80 });
  });
});
