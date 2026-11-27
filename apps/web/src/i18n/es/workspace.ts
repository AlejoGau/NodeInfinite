/** Cambio de vista, selector de proceso y estados de la vista técnica (docs/12 §9.7, §10.1, §10.2 y §10.8). */
export const workspaceMessages = {
  // Cambio de vista
  'workspace.view.label': 'Vista',
  'workspace.view.board': 'Negocio',
  'workspace.view.flow': 'Técnica',
  'workspace.view.flowUnavailable': 'La vista técnica necesita una pantalla más grande',

  // Selector de proceso
  'workspace.process.label': 'Proceso',
  'workspace.process.optionOne': '{name} · 1 nodo',
  'workspace.process.option': '{name} · {count} nodos',

  // Estados
  'workspace.loading': 'Cargando el flujo…',
  'workspace.empty.title': 'Todavía no hay procesos',
  'workspace.empty.body':
    'Los procesos se dibujan en el tablero como marcos. Dibujá uno o pedíselo al asistente, y después automatizalo acá.',
  'workspace.goToBoard': 'Ir al tablero',
  'workspace.missing.title': 'Este proceso ya no está en el tablero.',
  'workspace.missing.body':
    'Su flujo sigue guardado: si se deshace el borrado del marco, vuelve. Elegí otro proceso o volvé al tablero.',
  'workspace.catalogError.title': 'No se pudo cargar el catálogo de nodos',
  'workspace.catalogError.body': 'Sin el catálogo no se pueden mostrar ni editar los nodos.',
  'workspace.retry': 'Reintentar',
  'workspace.storageUnavailable':
    'Este navegador no permite guardar el flujo. Lo que hagas se pierde al cerrar.',
  'workspace.newerVersion':
    'Este flujo se guardó con una versión más nueva de NodeInfinite. Se muestra solo para leer.',
  'workspace.readOnlyBanner': 'Para editar el flujo, usá una pantalla de 1024 px o más.',
  'workspace.tooSmall.title': 'La vista técnica necesita una pantalla más grande.',
  'workspace.tooSmall.body':
    'Desde una computadora, o una tablet en horizontal, vas a poder ver y editar el flujo.',
  'workspace.tooSmall.goToBoard': 'Ir a la vista negocio',

  // Vista técnica
  'workspace.heading': 'Vista técnica: «{name}»',
  'workspace.canvasLabel': 'Flujo de «{name}»',
  'workspace.toast.deletedBoundNode': 'Nodo eliminado. «{label}» volvió a ser documentación en el tablero.',
  'workspace.toast.fixApplied': 'Arreglo aplicado',
  'workspace.toast.fixFailed': 'No se pudo aplicar el arreglo: el flujo cambió.',
} as const satisfies Record<`workspace.${string}`, string>;
