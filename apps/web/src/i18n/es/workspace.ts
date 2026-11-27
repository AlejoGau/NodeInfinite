/**
 * Panel del paso, selector de proceso y estados de la vista técnica en grande (ADR-0017; docs/12 §9.7, §10.1, §10.2 y
 * §10.8).
 */
export const workspaceMessages = {
  // Vista en grande
  'workspace.backToBoard': 'Volver al tablero',

  // Panel del paso (ADR-0017)
  'workspace.stepPanel.stepLabel': 'Detalle del paso',
  'workspace.stepPanel.processLabel': 'Detalle del proceso',
  'workspace.stepPanel.kindStep': 'Paso',
  'workspace.stepPanel.kindProcess': 'Proceso',
  'workspace.stepPanel.close': 'Cerrar el panel',
  'workspace.stepPanel.openLarge': 'Abrir en grande',
  'workspace.stepPanel.openLargeUnavailable': 'La vista en grande necesita una pantalla más grande',
  'workspace.stepPanel.stepFlowHeading': 'Lo que hace este paso',
  'workspace.stepPanel.processFlowHeading': 'El flujo del proceso',
  'workspace.stepPanel.inspectorHint': 'Elegí un nodo del flujo para ver y cambiar su configuración.',
  'workspace.stepPanel.problemsHeading': 'Problemas',
  'workspace.stepPanel.unbound.title': 'Este paso todavía no se hace solo',
  'workspace.stepPanel.unbound.body':
    'Por ahora es documentación: cuenta lo que alguien hace a mano. Si lo convertís en un paso automatizado, elegís qué tiene que hacer y lo configurás acá mismo.',
  'workspace.stepPanel.unbound.requestedBody':
    'Alguien pidió que este paso se haga solo. Convertilo en un paso automatizado para elegir qué tiene que hacer.',
  'workspace.stepPanel.emptyFlow.title': 'Este proceso todavía no tiene lógica',
  'workspace.stepPanel.emptyFlow.body':
    'Elegí uno de sus pasos en el tablero y convertilo en un paso automatizado para empezar.',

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
  'workspace.tooSmall.goToBoard': 'Volver al tablero',

  // Vista técnica
  'workspace.heading': 'Vista técnica: «{name}»',
  'workspace.canvasLabel': 'Flujo de «{name}»',
  'workspace.toast.deletedBoundNode': 'Nodo eliminado. «{label}» volvió a ser documentación en el tablero.',
  'workspace.toast.fixApplied': 'Arreglo aplicado',
  'workspace.toast.fixFailed': 'No se pudo aplicar el arreglo: el flujo cambió.',
} as const satisfies Record<`workspace.${string}`, string>;
