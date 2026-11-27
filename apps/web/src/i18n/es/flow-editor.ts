/** Lienzo técnico, tarjetas, paleta, conexiones y acciones (docs/12 §9.7). La vista técnica dice «nodo» (D15). */
export const flowEditorMessages = {
  // Lienzo
  'flowEditor.canvas.ariaLabel': 'Lienzo del flujo',
  'flowEditor.canvas.keyboardHelp':
    'Flechas para moverte entre nodos siguiendo las conexiones. Shift y flechas para mover el nodo. Enter abre el inspector. Suprimir lo elimina.',

  // Barra del lienzo
  'flowEditor.toolbar.label': 'Herramientas del flujo',
  'flowEditor.toolbar.addNode': 'Agregar nodo',
  'flowEditor.toolbar.undo': 'Deshacer',
  'flowEditor.toolbar.redo': 'Rehacer',
  'flowEditor.toolbar.fitView': 'Ver todo',
  'flowEditor.key.ctrl': 'Ctrl',
  'flowEditor.key.undo': 'Ctrl+Z',
  'flowEditor.key.redo': 'Ctrl+Y',
  'flowEditor.key.delete': 'Supr',

  // Tarjeta de nodo
  'flowEditor.node.roleDescription': 'nodo',
  'flowEditor.node.ariaLabel': '{label}, {type} ({category}). Clave: {key}.',
  'flowEditor.node.ariaLabelUnknown': '{label}, tipo no disponible: {type} · v{version}. Clave: {key}.',
  'flowEditor.node.unknownType': 'Tipo no disponible: {type} · v{version}',
  'flowEditor.node.binding': 'Paso: «{label}»',
  'flowEditor.node.disabled': 'Desactivado',
  'flowEditor.issues.oneError': '1 error',
  'flowEditor.issues.errors': '{count} errores',
  'flowEditor.issues.oneWarning': '1 advertencia',
  'flowEditor.issues.warnings': '{count} advertencias',

  // Puertos
  'flowEditor.port.mainInput': 'Entrada',
  'flowEditor.port.mainOutput': 'Salida',
  'flowEditor.port.error': 'Error',
  'flowEditor.port.ghostInput': 'Entrada que ya no existe',
  'flowEditor.port.ghostOutput': 'Salida que ya no existe',
  'flowEditor.port.inputAriaLabel': 'Entrada «{port}» de «{node}»',
  'flowEditor.port.outputAriaLabel': 'Salida «{port}» de «{node}»',
  'flowEditor.port.singleOutputAriaLabel': 'Salida de «{node}»',
  'flowEditor.port.addAfter': 'Agregar un nodo después de «{node}» (salida «{port}»)',
  'flowEditor.port.addAfterSingle': 'Agregar un nodo después de «{node}»',

  // Barra del nodo seleccionado
  'flowEditor.nodeToolbar.label': 'Acciones del nodo',
  'flowEditor.nodeToolbar.open': 'Abrir',
  'flowEditor.nodeToolbar.connections': 'Conexiones…',
  'flowEditor.nodeToolbar.showInBoard': 'Ver en el tablero',
  'flowEditor.nodeToolbar.delete': 'Eliminar',

  // Flujo vacío
  'flowEditor.empty.title': 'Este proceso todavía no tiene nodos',
  'flowEditor.empty.body':
    'Empezá por un disparador: es lo que hace arrancar el proceso. O convertí un paso que ya dibujaste en el tablero.',
  'flowEditor.empty.addTrigger': 'Agregar un disparador',
  'flowEditor.empty.convert': 'Convertir un paso del tablero',
  'flowEditor.empty.searchHint': 'para buscar cualquier nodo',

  // Paleta
  'flowEditor.palette.title': 'Agregar nodo',
  'flowEditor.palette.titleTrigger': 'Agregar un disparador',
  'flowEditor.palette.titleAfter': 'Después de «{node}» · {port}',
  'flowEditor.palette.searchLabel': 'Buscar un nodo o una acción',
  'flowEditor.palette.placeholder': 'Buscá qué tiene que hacer: email, esperar, decidir…',
  'flowEditor.palette.suggested': 'Sugeridos',
  'flowEditor.palette.goToNode': 'Ir a un nodo',
  'flowEditor.palette.actions': 'Acciones',
  'flowEditor.palette.action.fitView': 'Ver todo',
  'flowEditor.palette.action.showProblems': 'Ver problemas',
  'flowEditor.palette.action.goToBoard': 'Ir a la vista negocio',
  'flowEditor.palette.action.connectExisting': 'Conectar con un nodo que ya existe…',
  'flowEditor.palette.empty':
    'No encontramos «{query}». Probá con otras palabras, como «email», «esperar» o «decidir».',
  'flowEditor.palette.keyboardHint': '↑↓ para moverte · Enter para elegir · Esc para cerrar',

  // Conexiones
  'flowEditor.connections.title': 'Conexiones de «{node}»',
  'flowEditor.connections.tabsLabel': 'Conexiones del nodo',
  'flowEditor.connections.tab.list': 'Conexiones',
  'flowEditor.connections.tab.connect': 'Conectar con…',
  'flowEditor.connections.none': 'Este nodo todavía no tiene conexiones.',
  'flowEditor.connections.outgoing': 'Sale hacia «{node}»',
  'flowEditor.connections.outgoingPort': 'Sale por «{port}» hacia «{node}»',
  'flowEditor.connections.incoming': 'Entra desde «{node}»',
  'flowEditor.connections.remove': 'Quitar',
  'flowEditor.connections.removeLabel': 'Quitar: {connection}',
  'flowEditor.connections.outputLabel': 'Salida',
  'flowEditor.connections.searchLabel': 'Buscar el nodo de destino',
  'flowEditor.connections.searchPlaceholder': 'Buscá por nombre o clave…',
  'flowEditor.connections.targets': 'Nodos',
  'flowEditor.connections.noTargets': 'No hay otros nodos para conectar.',
  'flowEditor.connections.noOutputs': 'Este nodo no tiene salidas.',
  'flowEditor.connections.missingTitle': 'Conexiones',
  'flowEditor.connections.missingBody': 'Este nodo ya no existe.',
  'flowEditor.connections.reason.cycle': 'Formaría un ciclo',
  'flowEditor.connections.reason.duplicate': 'Ya está conectado',
  'flowEditor.connections.reason.sameNode': 'Es el mismo nodo',
  'flowEditor.connections.reason.trigger': 'Es un disparador',
  'flowEditor.connections.reason.noInput': 'No tiene esa entrada',
  'flowEditor.connections.reason.noOutput': 'Esa salida ya no existe',
  'flowEditor.connections.reason.missing': 'El nodo ya no existe',

  // Por qué no se pudo agregar o conectar
  'flowEditor.failure.cycle': 'Esa conexión formaría un ciclo: los flujos no vuelven atrás.',
  'flowEditor.failure.duplicate': 'Esos nodos ya están conectados por esa salida.',
  'flowEditor.failure.sameNode': 'Un nodo no se puede conectar consigo mismo.',
  'flowEditor.failure.targetIsTrigger':
    'Un disparador no recibe conexiones: es el que hace empezar el proceso.',
  'flowEditor.failure.unknownSourcePort': 'Esa salida ya no existe.',
  'flowEditor.failure.unknownTargetPort': 'Ese nodo no tiene esa entrada.',
  'flowEditor.failure.nodeNotFound': 'Ese nodo ya no existe.',
  'flowEditor.failure.readOnly': 'Este flujo se muestra solo para leer.',
  'flowEditor.failure.limit': 'El flujo llegó al máximo de nodos o conexiones.',
  'flowEditor.failure.invalid': 'No se pudo hacer el cambio.',

  // Avisos
  'flowEditor.toast.undo': 'Deshacer',
  'flowEditor.toast.nodeAdded': 'Nodo «{label}» agregado',
  'flowEditor.toast.deletedNode': 'Nodo «{label}» eliminado',
  'flowEditor.toast.deletedNodes': '{count} nodos eliminados',
  'flowEditor.toast.deletedEdge': 'Conexión eliminada',
  'flowEditor.toast.deletedEdges': '{count} conexiones eliminadas',
  'flowEditor.toast.connected': 'Conectado: «{source}» → «{target}»',
  'flowEditor.toast.disconnected': 'Conexión quitada',

  // Probar y publicar
  'flowEditor.actions.problemsLabel': 'Problemas del flujo: {summary}. Ver problemas',
  'flowEditor.actions.noProblems': 'sin problemas',
  'flowEditor.actions.noProblemsShort': 'Sin problemas',
  'flowEditor.actions.test': 'Probar',
  'flowEditor.actions.publish': 'Publicar',
  'flowEditor.actions.publishBlocked': '{count} errores por resolver',
  'flowEditor.actions.testUnavailable': 'Probar va a estar disponible cuando NodeInfinite tenga servidor.',
  'flowEditor.actions.publishUnavailable':
    'Publicar va a estar disponible cuando NodeInfinite tenga servidor.',
} as const satisfies Record<`flowEditor.${string}`, string>;

/** Textos de xyflow en el lienzo técnico: dice «nodo» y «conexión» (docs/12 §10.10). */
export const flowCanvasAriaLabels = {
  'node.a11yDescription.default':
    'Flechas para moverte entre nodos siguiendo las conexiones. Enter abre el inspector. Suprimir elimina el nodo.',
  'node.a11yDescription.keyboardDisabled':
    'Flechas para moverte entre nodos siguiendo las conexiones. Shift y flechas para mover el nodo. Enter abre el inspector. Suprimir lo elimina.',
  'node.a11yDescription.ariaLiveMessage': ({
    direction,
    x,
    y,
  }: {
    direction: string;
    x: number;
    y: number;
  }) => `Nodo movido hacia ${direction}. Nueva posición: x ${Math.round(x)}, y ${Math.round(y)}`,
  'edge.a11yDescription.default': 'Conexión entre dos nodos. Se quita desde «Conexiones…» del nodo.',
  'controls.ariaLabel': 'Controles del lienzo',
  'controls.zoomIn.ariaLabel': 'Acercar',
  'controls.zoomOut.ariaLabel': 'Alejar',
  'controls.fitView.ariaLabel': 'Ver todo',
  'controls.interactive.ariaLabel': 'Bloquear o desbloquear el lienzo',
  'minimap.ariaLabel': 'Minimapa del flujo',
  'handle.ariaLabel': 'Puerto de conexión',
};
