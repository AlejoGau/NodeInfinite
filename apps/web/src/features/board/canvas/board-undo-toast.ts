import { undoToastAction } from '../../../components/ui/undo-toast-action';
import type { ShowToast, ToastAction } from '../../../components/ui/toast';
import type { BoardHistory } from '../conversion';
import { BOARD_UNDO_TARGET_ID, type BoardStore } from '../model/board-store';

/**
 * El «Deshacer» de un aviso del tablero. Se llama justo después de la acción: guarda su paso y, al tocarlo, lo deshace
 * solo si sigue siendo lo último (con coordinador, lo último de toda la vista negocio). Si no, avisa y no deshace otra
 * cosa (mismo patrón que los avisos del flujo: undoToastAction).
 */
export function boardUndoToastAction(options: {
  readonly store: BoardStore;
  readonly history: BoardHistory | undefined;
  readonly label: string;
  readonly showToast: ShowToast;
}): ToastAction {
  const { store, history, label, showToast } = options;
  const step = store.latestStep();
  return undoToastAction(
    label,
    () =>
      history
        ? history.undoIfLatest(BOARD_UNDO_TARGET_ID, () => store.isLatestStep(step))
        : store.undoStep(step),
    showToast,
  );
}
