import type { CatalogIndex, ProcessId } from '@nodeinfinite/contracts';
import type { FlowValidationResult } from '@nodeinfinite/flow-rules';
import { useEffect, useState } from 'react';

import type { BoardStore } from '../../board/model/board-store';
import type { FlowStore } from '../../flow-document';
import { buildBoardContext } from './board-context';
import { FlowValidationService, useFlowValidation } from './flow-validation-service';

/**
 * La validación del borrador mientras se lo muestra (la vista técnica y el panel del paso). Escucha desde el efecto
 * (start) hasta su limpieza (dispose), así una instancia descartada por el montaje doble de StrictMode nunca queda
 * suscrita. Revalida ya cuando cambia el tablero: los vínculos dependen de él.
 */
export function useLiveValidation(input: {
  readonly store: FlowStore;
  readonly catalog: CatalogIndex;
  readonly boardStore: BoardStore;
  readonly processId: ProcessId;
}): { readonly service: FlowValidationService; readonly validation: FlowValidationResult } {
  const { store, catalog, boardStore, processId } = input;
  const [service] = useState(
    () =>
      new FlowValidationService({
        store,
        catalog,
        getBoardContext: () => buildBoardContext(boardStore.getSnapshot(), processId),
      }),
  );
  useEffect(() => {
    service.start();
    const unsubscribe = boardStore.subscribe(() => service.refresh());
    return () => {
      unsubscribe();
      service.dispose();
    };
  }, [service, boardStore]);
  const validation = useFlowValidation(service);
  return { service, validation };
}
