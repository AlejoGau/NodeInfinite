import { processIdSchema } from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';

import { frame, sticky } from '../../test/fixtures/board';
import { BoardStore } from '../board/model/board-store';
import { chooseProcess, listProcesses, processOfElement } from './process-list';

function board() {
  const store = new BoardStore();
  store.addElements([
    frame('ventas', 'Ventas'),
    frame('turnos', 'Turnos y reservas'),
    frame('sin-titulo', ''),
    frame('agenda', 'Ágenda del local'),
    sticky('confirmo', 'Le confirmo el horario', 'turnos'),
    sticky('suelta', 'Comprar tinturas'),
  ]);
  return store.getSnapshot();
}

const id = (value: string) => processIdSchema.parse(value);

describe('listProcesses', () => {
  it('ordena los marcos alfabéticamente en español y nombra los que no tienen título', () => {
    expect(listProcesses(board()).map((process) => process.name)).toEqual([
      'Ágenda del local',
      'Proceso sin nombre',
      'Turnos y reservas',
      'Ventas',
    ]);
  });
});

describe('processOfElement', () => {
  it('un marco es su propio proceso; un elemento, el de su marco; uno suelto, ninguno', () => {
    const snapshot = board();
    expect(processOfElement(snapshot, 'ventas')).toBe('ventas');
    expect(processOfElement(snapshot, 'confirmo')).toBe('turnos');
    expect(processOfElement(snapshot, 'suelta')).toBeNull();
    expect(processOfElement(snapshot, 'no-existe')).toBeNull();
  });
});

describe('chooseProcess', () => {
  const base = { selectedElementIds: [], routeProcessId: null, lastProcessId: null };

  it('primero el de la selección del tablero, después el de la ruta', () => {
    const snapshot = board();
    expect(
      chooseProcess({
        ...base,
        board: snapshot,
        selectedElementIds: ['confirmo'],
        routeProcessId: id('ventas'),
      }),
    ).toBe('turnos');
    expect(
      chooseProcess({
        ...base,
        board: snapshot,
        selectedElementIds: ['suelta'],
        routeProcessId: id('ventas'),
      }),
    ).toBe('ventas');
  });

  it('después, el último abierto si todavía existe; si no, el primero alfabético', () => {
    const snapshot = board();
    expect(chooseProcess({ ...base, board: snapshot, lastProcessId: 'ventas' })).toBe('ventas');
    expect(chooseProcess({ ...base, board: snapshot, lastProcessId: 'borrado' })).toBe('agenda');
  });

  it('un proceso de la ruta que ya no está en el tablero no se elige; sin marcos, ninguno', () => {
    expect(chooseProcess({ ...base, board: board(), routeProcessId: id('borrado') })).toBe('agenda');
    expect(chooseProcess({ ...base, board: new BoardStore().getSnapshot() })).toBeNull();
  });
});
