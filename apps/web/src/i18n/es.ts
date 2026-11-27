import { boardConversionMessages } from './es/board-conversion';
import { catalogMessages } from './es/catalog';
import { coreMessages } from './es/core';
import { flowEditorMessages } from './es/flow-editor';
import { flowInspectorMessages } from './es/flow-inspector';
import { flowPanelMessages } from './es/flow-panel';
import { starterTemplateMessages } from './es/starter-templates';
import { uiMessages } from './es/ui';
import { workspaceMessages } from './es/workspace';

/**
 * Textos de la interfaz en español. Las claves están en inglés.
 * Un archivo por feature (docs/12-vista-tecnica.md §9.7), cada uno con su prefijo: así dos unidades de trabajo nunca
 * tocan el mismo archivo. messages.test.ts verifica que ninguna clave se repita entre módulos.
 */
export const messages = {
  ...coreMessages,
  ...uiMessages,
  ...catalogMessages,
  ...flowEditorMessages,
  ...flowPanelMessages,
  ...flowInspectorMessages,
  ...boardConversionMessages,
  ...workspaceMessages,
  ...starterTemplateMessages,
} as const;

export type MessageKey = keyof typeof messages;

export * from './es/core-labels';
export * from './es/flow-vocabulary';
export * from './es/starter-templates';
