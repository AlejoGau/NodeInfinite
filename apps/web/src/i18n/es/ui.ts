/** Textos de las primitivas de interfaz y de la carga de flujos (docs/12 §9.7). */
export const uiMessages = {
  'ui.dialog.close': 'Cerrar',
  'ui.toast.undoStale': 'Ya hiciste otros cambios: usá Ctrl+Z para deshacer.',
  'ui.field.required': '(obligatorio)',
  'ui.flow.loading': 'Cargando el flujo…',
  'ui.flow.unnamedProcess': 'Proceso sin nombre',
  'ui.flow.storageUnavailable':
    'Este navegador no permite guardar el flujo. Lo que hagas se pierde al cerrar.',
  'ui.flow.newerSchema':
    'Este flujo se guardó con una versión más nueva de NodeInfinite. Se muestra solo para leer.',
} as const satisfies Record<`ui.${string}`, string>;
