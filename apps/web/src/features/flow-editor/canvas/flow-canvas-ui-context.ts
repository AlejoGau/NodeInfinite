import type { NodeId } from '@nodeinfinite/contracts';
import { createContext, useContext } from 'react';

import type { FlowValidationService } from '../model/flow-validation-service';

/** Lo que las tarjetas necesitan del lienzo. Las acciones las resuelve FlowCanvas; la tarjeta solo las pide. */
export type FlowCanvasUi = {
  readonly validation: FlowValidationService;
  readonly bindingLabels: ReadonlyMap<NodeId, string>;
  readonly readOnly: boolean;
  /** La barra del nodo aparece solo con un nodo seleccionado. */
  readonly singleSelection: boolean;
  readonly openInspector: (nodeId: NodeId) => void;
  readonly openConnections: (nodeId: NodeId, port?: string) => void;
  readonly showInBoard: (elementId: string) => void;
  /** El «+» de una salida: abre la paleta en modo «después de». */
  readonly addAfter: (nodeId: NodeId, port: string) => void;
  readonly remove: (nodeId: NodeId) => void;
};

export const FlowCanvasUiContext = createContext<FlowCanvasUi | null>(null);

export function useFlowCanvasUi(): FlowCanvasUi {
  const ui = useContext(FlowCanvasUiContext);
  if (!ui) throw new Error('useFlowCanvasUi debe usarse dentro de <FlowCanvas>');
  return ui;
}
