import type { Connector, FrameElement, StickyElement } from '@nodeinfinite/contracts';

/** Elementos del tablero para tests: un marco y notas con ids legibles. */
export function frame(id: string, title: string): FrameElement {
  return { id, kind: 'frame', title, geometry: { x: 0, y: 0, width: 1200, height: 400 } };
}

export function sticky(id: string, text: string, frameId?: string, x = 40): StickyElement {
  return {
    id,
    kind: 'sticky',
    color: 'yellow',
    text,
    geometry: { x, y: 80, width: 160, height: 120 },
    ...(frameId !== undefined && { frameId }),
  };
}

export function connector(from: string, to: string): Pick<Connector, 'from' | 'to'> {
  return { from, to };
}
