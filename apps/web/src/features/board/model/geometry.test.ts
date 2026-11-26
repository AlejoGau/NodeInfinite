import type { BoardElement } from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';

import { DEFAULT_SIZES, createElement } from './element-factory';
import { absoluteRect, cascadePoint, findFrameAt, findFreeOrigin } from './geometry';

const frame = (id: string, x: number, y: number, width: number, height: number): BoardElement => ({
  id,
  kind: 'frame',
  title: id,
  geometry: { x, y, width, height },
});

describe('findFrameAt', () => {
  it('elige el marco más chico que contiene el punto', () => {
    const elements = [frame('grande', 0, 0, 1000, 1000), frame('chico', 100, 100, 200, 200)];
    expect(findFrameAt({ x: 150, y: 150 }, elements)?.id).toBe('chico');
    expect(findFrameAt({ x: 900, y: 900 }, elements)?.id).toBe('grande');
    expect(findFrameAt({ x: 2000, y: 0 }, elements)).toBeUndefined();
  });
});

describe('absoluteRect', () => {
  it('suma la posición del marco a la de su contenido', () => {
    const container = frame('f', 100, 50, 500, 300);
    const child: BoardElement = {
      id: 'a',
      kind: 'text',
      text: 'x',
      frameId: 'f',
      geometry: { x: 10, y: 20, width: 30, height: 40 },
    };
    const byId = new Map([
      ['f', container],
      ['a', child],
    ]);
    expect(absoluteRect(child, byId)).toEqual({ x: 110, y: 70, width: 30, height: 40 });
  });
});

describe('findFreeOrigin', () => {
  it('en un lienzo vacío arranca en el origen', () => {
    expect(findFreeOrigin([])).toEqual({ x: 0, y: 0 });
  });

  it('ubica lo nuevo a la derecha de todo', () => {
    expect(findFreeOrigin([frame('f', 0, 40, 500, 300)], 100)).toEqual({ x: 600, y: 40 });
  });
});

describe('cascadePoint', () => {
  it('corre el punto si ya hay un elemento centrado ahí', () => {
    const existing = createElement('sticky', { id: 'a', center: { x: 0, y: 0 }, frameTitle: '' });
    expect(cascadePoint({ x: 0, y: 0 }, [existing], 32)).toEqual({ x: 32, y: 32 });
    expect(cascadePoint({ x: 500, y: 500 }, [existing], 32)).toEqual({ x: 500, y: 500 });
  });
});

describe('createElement', () => {
  it('centra el elemento en el punto pedido', () => {
    const element = createElement('sticky', { id: 'a', center: { x: 100, y: 100 }, frameTitle: '' });
    const { width, height } = DEFAULT_SIZES.sticky;
    expect(element.geometry).toEqual({ x: 100 - width / 2, y: 100 - height / 2, width, height });
  });

  it('las formas guardan su variante', () => {
    expect(createElement('diamond', { id: 'a', center: { x: 0, y: 0 }, frameTitle: '' })).toMatchObject({
      kind: 'shape',
      variant: 'diamond',
    });
  });
});
