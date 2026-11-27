/**
 * Tablero: estados de los pasos, conversión y pedido de automatización (docs/12 §9.7, §10.12 a §10.14).
 * Es la vista negocio: se dice «paso», nunca «nodo» (D15).
 */
export const boardConversionMessages = {
  // Insignia del paso y nombre accesible
  'conversion.status.documentation': 'Documentación',
  'conversion.status.automationRequested': 'A automatizar',
  'conversion.status.inProgress': 'En construcción',
  'conversion.status.withProblems': 'Con problemas',
  'conversion.status.waitingForPerson': 'Esperando a una persona',
  'conversion.status.automated': 'Automatizado',
  'conversion.aria.withStatus': '{description}. Estado: {status}.',
  'conversion.badge.errorsOne': 'Falta configurar 1 cosa',
  'conversion.badge.errors': 'Falta configurar {count} cosas',
  'conversion.coverage': '{inProgress} de {steps} pasos en construcción',

  // Barra del elemento
  'conversion.action.convert': 'Convertir en paso automatizado',
  'conversion.action.request': 'Quiero que esto se haga solo',
  'conversion.action.cancelRequest': 'Quitar el pedido de automatización',
  'conversion.action.showInTechnicalView': 'Ver en vista técnica',
  'conversion.action.openProcessFlow': 'Abrir vista técnica',
  'conversion.outsideFrame': 'Para automatizarlo, ponelo dentro de un proceso.',

  // Pedido de automatización
  'conversion.request.title': 'Quiero que esto se haga solo',
  'conversion.request.noteLabel': 'Nota para quien lo automatice (opcional)',
  'conversion.request.counter': '{count} de {max}',
  'conversion.request.submit': 'Pedir automatización',
  'conversion.request.cancel': 'Cancelar',
  'conversion.toast.requested': 'Pedido enviado al equipo técnico',
  'conversion.toast.requestRemoved': 'Pedido de automatización quitado',
  'conversion.toast.undo': 'Deshacer',

  // Diálogo de conversión
  'conversion.dialog.title': 'Convertir en paso automatizado',
  'conversion.dialog.context': '«{label}» · Proceso «{process}»',
  'conversion.dialog.tabsLabel': 'Cómo automatizar el paso',
  'conversion.dialog.tab.new': 'Tipo de paso nuevo',
  'conversion.dialog.tab.existing': 'Usar pasos que ya existen ({count})',
  'conversion.dialog.searchLabel': 'Buscá qué tiene que hacer…',
  'conversion.dialog.suggested': 'Sugeridos para este paso',
  'conversion.dialog.reason': 'Porque el paso habla de {keywords}',
  'conversion.dialog.noResults': 'No encontramos un tipo de paso con esas palabras. Probá con otras.',
  'conversion.dialog.loading': 'Preparando el proceso…',
  'conversion.dialog.existingLabel': 'Pasos automatizados que todavía no están unidos a nada del tablero',
  'conversion.dialog.existingEmpty': 'En este proceso no hay pasos automatizados sueltos para usar.',
  'conversion.dialog.existingOption': '{label} · {type}',
  'conversion.dialog.bind': 'Vincular',
  'conversion.dialog.close': 'Cerrar',
  'conversion.dialog.failed': 'No se pudo convertir el paso. Probá de nuevo.',
  'conversion.dialog.readOnly': 'Este proceso se muestra solo para leer: no se puede convertir el paso.',

  // Conexiones sugeridas
  'conversion.edges.title': '¿Unimos también la automatización?',
  'conversion.edges.bodyOne':
    'En el tablero, este paso está unido a «{label}», que ya está automatizado. ¿Unimos también la automatización?',
  'conversion.edges.bodyMany':
    'En el tablero, este paso está unido a otros pasos que ya están automatizados. ¿Unimos también la automatización?',
  'conversion.edges.option': 'De «{from}» a «{to}»',
  'conversion.edges.listLabel': 'Uniones sugeridas',
  'conversion.edges.connect': 'Unir las elegidas',
  'conversion.edges.skip': 'Ahora no',

  // Avisos
  'conversion.toast.deletedBound': 'Elemento eliminado. Su automatización quedó pendiente de revisión.',
  'conversion.toast.converted': '«{label}» ahora es un paso automatizado',
  'conversion.toast.bound': '«{label}» ahora usa un paso automatizado que ya existía',
  'conversion.toast.showInTechnicalView': 'Ver en vista técnica',
  'conversion.toast.edgesConnected': 'Listo: los pasos elegidos quedaron unidos',
} as const satisfies Record<`conversion.${string}`, string>;
