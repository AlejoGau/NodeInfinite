import type { BoardElement, FrameElement } from '@nodeinfinite/contracts';

export type Point = { x: number; y: number };
export type Rect = { x: number; y: number; width: number; height: number };

/** Rectángulo de un elemento en coordenadas absolutas del lienzo. */
export function absoluteRect(element: BoardElement, elementsById: ReadonlyMap<string, BoardElement>): Rect {
  const { x, y, width, height } = element.geometry;
  if (element.kind === 'frame' || !element.frameId) return { x, y, width, height };
  const frame = elementsById.get(element.frameId);
  if (!frame) return { x, y, width, height };
  return { x: frame.geometry.x + x, y: frame.geometry.y + y, width, height };
}

export function containsPoint(rect: Rect, point: Point): boolean {
  return (
    point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height
  );
}

/** El marco (proceso) más chico que contiene el punto. Los marcos siempre están sueltos en el lienzo. */
export function findFrameAt(point: Point, elements: readonly BoardElement[]): FrameElement | undefined {
  let best: FrameElement | undefined;
  for (const element of elements) {
    if (element.kind !== 'frame' || !containsPoint(element.geometry, point)) continue;
    const area = element.geometry.width * element.geometry.height;
    if (!best || area < best.geometry.width * best.geometry.height) best = element;
  }
  return best;
}

/** Caja que envuelve a todos los elementos sueltos (los de adentro de un marco ya están dentro de él). */
export function topLevelBounds(elements: readonly BoardElement[]): Rect | null {
  const topLevel = elements.filter((element) => element.kind === 'frame' || !element.frameId);
  if (topLevel.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const { geometry } of topLevel) {
    minX = Math.min(minX, geometry.x);
    minY = Math.min(minY, geometry.y);
    maxX = Math.max(maxX, geometry.x + geometry.width);
    maxY = Math.max(maxY, geometry.y + geometry.height);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** Un lugar libre para algo nuevo: a la derecha de todo lo que ya hay. */
export function findFreeOrigin(elements: readonly BoardElement[], gap = 160): Point {
  const bounds = topLevelBounds(elements);
  if (!bounds) return { x: 0, y: 0 };
  return { x: bounds.x + bounds.width + gap, y: bounds.y };
}

/**
 * Si ya hay un elemento suelto centrado en ese punto, corre el punto en diagonal.
 * Así, agregar varias notas seguidas no las apila una encima de la otra.
 */
export function cascadePoint(point: Point, elements: readonly BoardElement[], step = 32, maxSteps = 20): Point {
  const centers = elements
    .filter((element) => element.kind === 'frame' || !element.frameId)
    .map(({ geometry }) => ({ x: geometry.x + geometry.width / 2, y: geometry.y + geometry.height / 2 }));

  let candidate = point;
  for (let attempt = 0; attempt < maxSteps; attempt++) {
    const taken = centers.some((center) => Math.abs(center.x - candidate.x) < 4 && Math.abs(center.y - candidate.y) < 4);
    if (!taken) return candidate;
    candidate = { x: candidate.x + step, y: candidate.y + step };
  }
  return candidate;
}
