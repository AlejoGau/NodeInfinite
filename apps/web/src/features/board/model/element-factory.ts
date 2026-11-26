import type { BoardElement, StickyColor } from '@nodeinfinite/contracts';

import type { Point } from './geometry';

/** Lo que se puede crear desde la barra de herramientas. */
export const NEW_ELEMENT_KINDS = ['sticky', 'rectangle', 'diamond', 'ellipse', 'text', 'frame'] as const;
export type NewElementKind = (typeof NEW_ELEMENT_KINDS)[number];

export const DEFAULT_SIZES: Record<NewElementKind, { width: number; height: number }> = {
  sticky: { width: 200, height: 140 },
  rectangle: { width: 200, height: 110 },
  diamond: { width: 160, height: 160 },
  ellipse: { width: 180, height: 110 },
  text: { width: 240, height: 48 },
  frame: { width: 760, height: 420 },
};

type CreateOptions = {
  id: string;
  /** Centro del elemento, en coordenadas del lienzo. */
  center: Point;
  frameTitle: string;
  stickyColor?: StickyColor;
};

export function createElement(kind: NewElementKind, options: CreateOptions): BoardElement {
  const size = DEFAULT_SIZES[kind];
  const geometry = {
    x: Math.round(options.center.x - size.width / 2),
    y: Math.round(options.center.y - size.height / 2),
    ...size,
  };
  const { id } = options;

  switch (kind) {
    case 'sticky':
      return { id, kind: 'sticky', color: options.stickyColor ?? 'yellow', text: '', geometry };
    case 'rectangle':
    case 'diamond':
    case 'ellipse':
      return { id, kind: 'shape', variant: kind, text: '', geometry };
    case 'text':
      return { id, kind: 'text', text: '', geometry };
    case 'frame':
      return { id, kind: 'frame', title: options.frameTitle, geometry };
  }
}
