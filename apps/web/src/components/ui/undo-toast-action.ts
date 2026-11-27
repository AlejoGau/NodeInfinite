import { t } from '../../i18n/t';
import type { ShowToast, ToastAction } from './toast';

/**
 * La acción «Deshacer» de un aviso. `undoIfLatest` deshace el paso de la acción del aviso solo si sigue siendo el
 * último de la historia (FlowStore.undoStep, UndoCoordinator.undoIfLatest). Si ya no lo es, no deshace otra cosa:
 * avisa que hay que usar Ctrl+Z.
 */
export function undoToastAction(
  label: string,
  undoIfLatest: () => boolean,
  showToast: ShowToast,
): ToastAction {
  return {
    label,
    onAction: () => {
      if (!undoIfLatest()) showToast(t('ui.toast.undoStale'), { tone: 'warning' });
    },
  };
}
