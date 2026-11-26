import { boardElementSchema, type ProcessDraft } from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';

import { layoutProcessDraft } from './process-layout';

function sequentialIds() {
  let next = 0;
  return () => `id-${++next}`;
}

const draft = (count: number, decisionAt?: number): ProcessDraft => ({
  name: 'Turnos',
  steps: Array.from({ length: count }, (_, index) => ({
    text: `Paso ${index + 1}`,
    kind: index === decisionAt ? 'decision' : 'step',
  })),
});

describe('layoutProcessDraft', () => {
  it('crea un marco con todos los pasos adentro, unidos en orden', () => {
    const layout = layoutProcessDraft(draft(3), { x: 100, y: 200 }, sequentialIds());

    expect(layout.frame).toMatchObject({ kind: 'frame', title: 'Turnos', geometry: { x: 100, y: 200 } });
    expect(layout.steps).toHaveLength(3);
    expect(layout.steps.every((step) => step.kind !== 'frame' && step.frameId === layout.frame.id)).toBe(true);
    expect(layout.connectors.map(({ from, to }) => [from, to])).toEqual([
      [layout.steps[0]?.id, layout.steps[1]?.id],
      [layout.steps[1]?.id, layout.steps[2]?.id],
    ]);
  });

  it('dibuja las decisiones como rombos', () => {
    const layout = layoutProcessDraft(draft(3, 1), { x: 0, y: 0 }, sequentialIds());
    expect(layout.steps[1]).toMatchObject({ kind: 'shape', variant: 'diamond', text: 'Paso 2' });
  });

  it('pasa a la fila siguiente después de 4 pasos, conectando de abajo hacia arriba', () => {
    const layout = layoutProcessDraft(draft(6), { x: 0, y: 0 }, sequentialIds());
    const firstRowY = layout.steps[0]?.geometry.y ?? 0;
    expect(layout.steps[4]?.geometry.y).toBeGreaterThan(firstRowY);
    expect(layout.connectors[3]).toMatchObject({ fromSide: 'bottom', toSide: 'top' });
    expect(layout.connectors[0]).toMatchObject({ fromSide: 'right', toSide: 'left' });
  });

  it('los pasos quedan dentro del marco y todo es válido', () => {
    const layout = layoutProcessDraft(draft(9, 4), { x: 0, y: 0 }, sequentialIds());
    const { width, height } = layout.frame.geometry;
    for (const step of layout.steps) {
      expect(step.geometry.x + step.geometry.width).toBeLessThanOrEqual(width);
      expect(step.geometry.y + step.geometry.height).toBeLessThanOrEqual(height);
      expect(boardElementSchema.safeParse(step).success).toBe(true);
    }
  });
});
