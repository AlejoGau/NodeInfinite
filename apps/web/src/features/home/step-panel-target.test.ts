import { describe, expect, it } from 'vitest';

import { frame, sticky } from '../../test/fixtures/board';
import { BoardStore } from '../board/model/board-store';
import { sameStepPanelTarget, stepPanelTargetFor } from './step-panel-target';

function board() {
  const store = new BoardStore();
  store.addElements([
    frame('turnos', 'Turnos y reservas'),
    sticky('confirmo', 'Le confirmo el horario', 'turnos'),
    sticky('suelta', 'Comprar tinturas'),
  ]);
  return store.getSnapshot();
}

describe('stepPanelTargetFor', () => {
  it('un paso dentro de un proceso es un paso; el marco, el proceso', () => {
    const snapshot = board();
    expect(stepPanelTargetFor(snapshot, ['confirmo'])).toEqual({
      kind: 'step',
      id: 'confirmo',
      processId: 'turnos',
    });
    expect(stepPanelTargetFor(snapshot, ['turnos'])).toEqual({
      kind: 'process',
      id: 'turnos',
      processId: 'turnos',
    });
  });

  it('sin selección, con varios elementos o con uno suelto, no hay panel', () => {
    const snapshot = board();
    expect(stepPanelTargetFor(snapshot, [])).toBeNull();
    expect(stepPanelTargetFor(snapshot, ['confirmo', 'turnos'])).toBeNull();
    expect(stepPanelTargetFor(snapshot, ['suelta'])).toBeNull();
    expect(stepPanelTargetFor(snapshot, ['no-existe'])).toBeNull();
  });

  it('compara por contenido', () => {
    const snapshot = board();
    expect(sameStepPanelTarget(stepPanelTargetFor(snapshot, ['confirmo']), stepPanelTargetFor(snapshot, ['confirmo']))).toBe(true);
    expect(sameStepPanelTarget(stepPanelTargetFor(snapshot, ['confirmo']), null)).toBe(false);
    expect(sameStepPanelTarget(null, null)).toBe(true);
  });
});
