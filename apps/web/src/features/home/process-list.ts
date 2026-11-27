import { processIdSchema, type ProcessId } from '@nodeinfinite/contracts';

import { elementLabel } from '../flow-document';
import type { BoardSnapshot } from '../board/model/board-store';

export type ProcessOption = { readonly id: ProcessId; readonly name: string };

/** Los procesos del tablero (sus marcos), en orden alfabético en español. Un título vacío es «Proceso sin nombre». */
export function listProcesses(board: BoardSnapshot): readonly ProcessOption[] {
  const options: ProcessOption[] = [];
  for (const element of board.elements) {
    if (element.kind !== 'frame') continue;
    const id = processIdSchema.safeParse(element.id);
    if (id.success) options.push({ id: id.data, name: elementLabel(element) });
  }
  return options.sort((a, b) => a.name.localeCompare(b.name, 'es') || a.id.localeCompare(b.id));
}

/** El proceso de un elemento del tablero: el marco mismo, o el marco que lo contiene. */
export function processOfElement(board: BoardSnapshot, elementId: string): ProcessId | null {
  const element = board.elementsById.get(elementId);
  if (!element) return null;
  const frameId = element.kind === 'frame' ? element.id : element.frameId;
  if (!frameId) return null;
  const parsed = processIdSchema.safeParse(frameId);
  return parsed.success ? parsed.data : null;
}

/**
 * A qué proceso lleva «Técnica» (docs/12-vista-tecnica.md §10.1): (1) el del elemento o marco seleccionado en el
 * tablero; (2) el de la ruta; (3) el último abierto, si todavía existe; (4) el primero alfabético; (5) ninguno.
 */
export function chooseProcess(input: {
  readonly board: BoardSnapshot;
  readonly selectedElementIds: readonly string[];
  readonly routeProcessId: ProcessId | null;
  readonly lastProcessId: string | null;
}): ProcessId | null {
  const processes = listProcesses(input.board);
  const exists = (id: string | null): id is ProcessId =>
    id !== null && processes.some((process) => process.id === id);

  for (const elementId of input.selectedElementIds) {
    const processId = processOfElement(input.board, elementId);
    if (exists(processId)) return processId;
  }
  if (exists(input.routeProcessId)) return input.routeProcessId;
  if (exists(input.lastProcessId)) return input.lastProcessId;
  return processes[0]?.id ?? null;
}
