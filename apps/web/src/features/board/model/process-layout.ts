import type { BoardElement, FrameElement, ProcessDraft } from '@nodeinfinite/contracts';

import type { IdGenerator } from '../../../shared/ids';
import type { NewConnector } from './board-store';
import type { Point } from './geometry';

const COLUMNS = 4;
const STEP_WIDTH = 200;
const STEP_HEIGHT = 120;
const DECISION_SIZE = 150;
const ROW_HEIGHT = Math.max(STEP_HEIGHT, DECISION_SIZE);
const GAP_X = 80;
const GAP_Y = 90;
const PADDING = 40;
const HEADER = 56;

export type ProcessLayout = {
  frame: FrameElement;
  steps: BoardElement[];
  connectors: NewConnector[];
};

/**
 * Convierte un borrador del asistente en un proceso dibujado: un marco con sus pasos en filas de
 * izquierda a derecha, unidos por conectores. Las decisiones se dibujan como rombos.
 */
export function layoutProcessDraft(draft: ProcessDraft, origin: Point, generateId: IdGenerator): ProcessLayout {
  const columns = Math.min(draft.steps.length, COLUMNS);
  const rows = Math.ceil(draft.steps.length / COLUMNS);

  const frame: FrameElement = {
    id: generateId(),
    kind: 'frame',
    title: draft.name,
    geometry: {
      x: Math.round(origin.x),
      y: Math.round(origin.y),
      width: PADDING * 2 + columns * STEP_WIDTH + (columns - 1) * GAP_X,
      height: HEADER + PADDING * 2 + rows * ROW_HEIGHT + (rows - 1) * GAP_Y,
    },
  };

  const steps: BoardElement[] = draft.steps.map((step, index) => {
    const column = index % COLUMNS;
    const row = Math.floor(index / COLUMNS);
    const cellX = PADDING + column * (STEP_WIDTH + GAP_X);
    const cellY = HEADER + PADDING + row * (ROW_HEIGHT + GAP_Y);

    if (step.kind === 'decision') {
      return {
        id: generateId(),
        kind: 'shape',
        variant: 'diamond',
        text: step.text,
        frameId: frame.id,
        geometry: {
          x: cellX + (STEP_WIDTH - DECISION_SIZE) / 2,
          y: cellY + (ROW_HEIGHT - DECISION_SIZE) / 2,
          width: DECISION_SIZE,
          height: DECISION_SIZE,
        },
      };
    }
    return {
      id: generateId(),
      kind: 'sticky',
      color: 'yellow',
      text: step.text,
      frameId: frame.id,
      geometry: { x: cellX, y: cellY + (ROW_HEIGHT - STEP_HEIGHT) / 2, width: STEP_WIDTH, height: STEP_HEIGHT },
    };
  });

  const connectors: NewConnector[] = [];
  for (let index = 0; index < steps.length - 1; index++) {
    const from = steps[index];
    const to = steps[index + 1];
    if (!from || !to) continue;
    const sameRow = Math.floor(index / COLUMNS) === Math.floor((index + 1) / COLUMNS);
    connectors.push(
      sameRow
        ? { from: from.id, to: to.id, fromSide: 'right', toSide: 'left' }
        : { from: from.id, to: to.id, fromSide: 'bottom', toSide: 'top' },
    );
  }

  return { frame, steps, connectors };
}
