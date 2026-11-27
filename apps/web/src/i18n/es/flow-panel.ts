/** Panel inferior: problemas, pendientes y lista de pasos (docs/12 §9.7 y §10.7). */
export const flowPanelMessages = {
  'flowPanel.label': 'Diagnósticos',
  'flowPanel.tabsLabel': 'Secciones del panel de diagnósticos',
  'flowPanel.tab.problems': 'Problemas',
  'flowPanel.tab.pending': 'Pendientes',
  'flowPanel.tab.steps': 'Lista de pasos',
  'flowPanel.expand': 'Expandir el panel de diagnósticos',
  'flowPanel.collapse': 'Contraer el panel de diagnósticos',

  // Totales (se anuncian agrupados a 1 s)
  'flowPanel.totals.announce': 'Diagnósticos: {errors}, {warnings}',
  'flowPanel.totals.oneError': '1 error',
  'flowPanel.totals.errors': '{count} errores',
  'flowPanel.totals.oneWarning': '1 advertencia',
  'flowPanel.totals.warnings': '{count} advertencias',

  // Problemas
  'flowPanel.problems.none': 'No hay problemas. Cuando haya servidor, este flujo se va a poder publicar.',
  'flowPanel.problems.group.flow': 'Proceso',
  'flowPanel.problems.group.edges': 'Conexiones',
  'flowPanel.problems.group.bindings': 'Vínculos con el tablero',
  'flowPanel.problems.goTo': 'Ir',
  'flowPanel.problems.view': 'Ver',
  'flowPanel.problems.showInBoard': 'Ver en el tablero',

  // Arreglos de un clic
  'flowPanel.fix.removeEdge': 'Quitar conexión',
  'flowPanel.fix.replaceReference': 'Cambiar a «{key}»',
  'flowPanel.fix.convertToExpression': 'Usar como expresión',
  'flowPanel.fix.editKey': 'Editar clave',
  'flowPanel.fix.addTrigger': 'Agregar un disparador',
  'flowPanel.fix.unbindElement': 'Desvincular',
  'flowPanel.fix.pruneBinding': 'Quitar nodos que no existen',

  // Pendientes
  'flowPanel.pending.none': 'No hay nada pendiente en este proceso.',
  'flowPanel.pending.request': '{label} · pedido el {date}',
  'flowPanel.pending.note': '«{note}»',
  'flowPanel.pending.convert': 'Convertir',
  'flowPanel.pending.orphan.elementMissing': 'El paso del tablero ya no existe',
  'flowPanel.pending.orphan.elementOutsideProcess': 'El paso quedó fuera del proceso',
  'flowPanel.pending.orphan.elementIsFrame': 'El vínculo apunta a un proceso entero',
  'flowPanel.pending.orphan.nodesMissing': 'Faltan nodos del vínculo',
  'flowPanel.pending.step': '{label} → {nodes} · {problems}',
  'flowPanel.pending.oneNode': '1 nodo',
  'flowPanel.pending.nodes': '{count} nodos',
  'flowPanel.pending.noProblems': 'sin problemas',
  'flowPanel.pending.oneProblem': '1 problema',
  'flowPanel.pending.problems': '{count} problemas',

  // Lista de pasos
  'flowPanel.steps.caption': 'Nodos del flujo en el orden en que se ejecutan',
  'flowPanel.steps.empty': 'Este flujo todavía no tiene nodos.',
  'flowPanel.steps.column.node': 'Nodo',
  'flowPanel.steps.column.incoming': 'Entra desde',
  'flowPanel.steps.column.outgoing': 'Sale hacia',
  'flowPanel.steps.column.problems': 'Problemas',
  'flowPanel.steps.column.actions': 'Acciones',
  'flowPanel.steps.none': '—',
  'flowPanel.steps.outgoingPort': '{node} (por «{port}»)',
  'flowPanel.steps.incomingPort': '{node} (por «{port}»)',
  'flowPanel.steps.noProblems': 'Ninguno',
  'flowPanel.steps.open': 'Abrir',
  'flowPanel.steps.openLabel': 'Abrir «{node}»',
  'flowPanel.steps.connections': 'Conexiones…',
  'flowPanel.steps.connectionsLabel': 'Conexiones de «{node}»',
} as const satisfies Record<`flowPanel.${string}`, string>;
