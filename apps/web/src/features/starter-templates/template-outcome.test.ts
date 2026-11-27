import type { BoardElement } from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';

import { captureTemplateBaseline, classifyTemplateOutcome } from './template-outcome';

const geometry = { x: 0, y: 0, width: 200, height: 120 };
const frame: BoardElement = { id: 'frame', kind: 'frame', title: 'Turnos', geometry };
const step: BoardElement = {
  id: 'step',
  kind: 'sticky',
  color: 'yellow',
  text: 'Reviso la agenda',
  frameId: 'frame',
  geometry,
};
const elsewhere: BoardElement = { id: 'other', kind: 'sticky', color: 'blue', text: 'Suelta', geometry };
const baseline = captureTemplateBaseline('frame', new Set(['frame', 'step']), [frame, step, elsewhere]);

describe('classifyTemplateOutcome', () => {
  it('sin cambios en el ejemplo, queda intacto aunque cambie el resto del tablero', () => {
    expect(classifyTemplateOutcome(baseline, [frame, step])).toBe('untouched');
  });

  it('cambiar, borrar o agregar un paso dentro del marco es editarlo', () => {
    expect(classifyTemplateOutcome(baseline, [frame, { ...step, text: 'Miro la agenda' }])).toBe('edited');
    expect(classifyTemplateOutcome(baseline, [frame])).toBe('edited');
    expect(classifyTemplateOutcome(baseline, [frame, step, { ...step, id: 'new' }])).toBe('edited');
  });

  it('sin su marco, el ejemplo está borrado', () => {
    expect(classifyTemplateOutcome(baseline, [step])).toBe('deleted');
  });
});
