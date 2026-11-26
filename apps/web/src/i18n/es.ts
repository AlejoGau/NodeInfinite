import type {
  BoardElementKind,
  CurrentTool,
  Industry,
  Priority,
  StickyColor,
  TeamSize,
} from '@nodeinfinite/contracts';

/**
 * Textos de la interfaz en español. Las claves están en inglés.
 * Las listas de opciones son `Record<...>` para que el compilador exija un texto por cada valor.
 */
export const messages = {
  'app.name': 'NodeInfinite',
  'app.loading': 'Cargando…',

  // Cuestionario inicial
  'onboarding.welcome': 'Te damos la bienvenida a NodeInfinite',
  'onboarding.intro': 'Son 5 preguntas rápidas para preparar tu espacio.',
  'onboarding.progress': 'Pregunta {current} de {total}',
  'onboarding.progressLabel': 'Progreso del cuestionario',
  'onboarding.optional': 'Opcional',
  'onboarding.back': 'Atrás',
  'onboarding.skip': 'Omitir',
  'onboarding.next': 'Siguiente',
  'onboarding.finish': 'Empezar',
  'onboarding.name.title': '¿Cómo se llama tu negocio?',
  'onboarding.name.help': 'Así vamos a llamar a tu espacio de trabajo. Lo podés cambiar después.',
  'onboarding.name.label': 'Nombre del negocio',
  'onboarding.name.placeholder': 'Ej.: Peluquería Marta',
  'onboarding.name.required': 'Escribí el nombre de tu negocio para seguir.',
  'onboarding.industry.title': '¿A qué se dedica?',
  'onboarding.industry.help': 'Elegí la opción que más se parezca.',
  'onboarding.industry.otherLabel': 'Contanos a qué se dedica',
  'onboarding.teamSize.title': '¿Cuántas personas trabajan?',
  'onboarding.teamSize.help': 'Contándote a vos.',
  'onboarding.tools.title': '¿Qué usan hoy para organizarse?',
  'onboarding.tools.help': 'Podés elegir varias.',
  'onboarding.priority.title': '¿Qué te gustaría ordenar primero?',
  'onboarding.priority.help': 'Empezamos por ahí; después sumás lo que quieras.',
  'onboarding.priority.otherLabel': 'Contanos qué',
  'onboarding.preview.name': 'Tu negocio',
  'onboarding.preview.industry': 'Rubro',
  'onboarding.preview.team': 'Equipo',
  'onboarding.preview.tools': 'Herramientas',
  'onboarding.preview.priority': 'Primero',
  'onboarding.preview.caption': 'Con tus respuestas armamos el punto de partida de tu tablero.',

  // Inicio
  'home.assistant.open': 'Abrir asistente',
  'home.assistant.close': 'Cerrar asistente',
  'home.assistant.toggle': 'Asistente',
  'home.theme.toDark': 'Cambiar a modo oscuro',
  'home.theme.toLight': 'Cambiar a modo claro',
  'home.workspaceLabel': 'Espacio de trabajo',

  // Tablero
  'board.loading': 'Cargando tu tablero…',
  'board.storageUnavailable': 'Este navegador no permite guardar el tablero. Lo que hagas se pierde al cerrar.',
  'board.ariaLabel': 'Tablero de procesos',
  'board.toolbar.label': 'Herramientas del tablero',
  'board.tool.sticky': 'Nota',
  'board.tool.rectangle': 'Rectángulo',
  'board.tool.diamond': 'Rombo (decisión)',
  'board.tool.ellipse': 'Círculo',
  'board.tool.text': 'Texto',
  'board.tool.frame': 'Proceso',
  'board.tool.undo': 'Deshacer',
  'board.tool.redo': 'Rehacer',
  'board.tool.withShortcut': '{label} ({shortcut})',
  'board.empty.title': 'Tu tablero está vacío',
  'board.empty.body':
    'Agregá una nota con doble clic o con la tecla N, o contale un proceso al asistente y lo dibuja por vos.',
  'board.empty.addSticky': 'Agregar una nota',
  'board.empty.openAssistant': 'Contarle un proceso al asistente',
  'board.element.delete': 'Eliminar',
  'board.element.connect': 'Conectar con otro elemento',
  'board.element.edit': 'Editar texto',
  'board.element.colorLabel': 'Color: {color}',
  'board.element.toolbarLabel': 'Acciones del elemento',
  'board.element.emptyText': 'Doble clic para escribir',
  'board.element.textLabel': 'Texto del elemento',
  'board.connect.hint': 'Elegí el elemento al que querés conectar. Esc para cancelar.',
  'board.frame.defaultTitle': 'Nuevo proceso',
  'board.frame.badge': 'Proceso',
  'board.frame.titleLabel': 'Nombre del proceso',
  'board.toast.deletedOne': 'Elemento eliminado',
  'board.toast.deletedMany': '{count} elementos eliminados',
  'board.toast.undo': 'Deshacer',
  'board.toast.processAdded': 'Proceso «{name}» agregado al tablero',
  'board.aria.node': '{kind}: {text}',

  // Asistente
  'assistant.title': 'Asistente',
  'assistant.status.checking': 'Buscando IA local…',
  'assistant.status.localAi': 'IA local · {model}',
  'assistant.status.basic': 'Modo básico, sin IA',
  'assistant.status.basicHelp':
    'Arma el proceso con los pasos que escribas. Para conversar con IA gratis, instalá Ollama y un modelo; se conecta solo.',
  'assistant.status.retry': 'Buscar de nuevo',
  'assistant.model.label': 'Modelo de IA local',
  'assistant.greeting':
    'Hola. Contame cómo funciona un proceso de {business}, paso por paso, y lo dibujo en el tablero.',
  'assistant.example': 'Por ejemplo: «{example}»',
  'assistant.useExample': 'Usar este ejemplo',
  'assistant.input.label': 'Mensaje para el asistente',
  'assistant.input.placeholder': 'Describí un proceso, paso por paso…',
  'assistant.input.hint': 'Enter para enviar · Shift + Enter para una línea nueva',
  'assistant.send': 'Enviar',
  'assistant.thinking': 'Pensando…',
  'assistant.messagesLabel': 'Conversación con el asistente',
  'assistant.draft.title': 'Propuesta: {name}',
  'assistant.draft.stepsLabel': 'Pasos propuestos',
  'assistant.draft.decision': 'Decisión',
  'assistant.draft.add': 'Agregar al tablero',
  'assistant.draft.discard': 'Descartar',
  'assistant.draft.added': 'Agregado al tablero',
  'assistant.draft.discarded': 'Descartado',
  'assistant.draft.show': 'Ver en el tablero',
  'assistant.basic.draftReply': 'Armé un proceso con {count} pasos. Revisalo y, si te sirve, agregalo al tablero.',
  'assistant.basic.needSteps':
    'Para dibujarlo necesito al menos dos pasos. Contámelos en orden, separados por punto, coma o «después».',
  'assistant.fallbackNotice': 'No pude usar la IA local, así que lo armé en modo básico.',
  'assistant.error': 'Algo salió mal. Probá de nuevo.',
  'assistant.you': 'Vos',

  // Avisos
  'toast.dismiss': 'Cerrar aviso',
} as const;

export type MessageKey = keyof typeof messages;

export const industryLabels: Record<Industry, string> = {
  beauty: 'Belleza y bienestar',
  retail: 'Comercio',
  food: 'Gastronomía',
  health: 'Salud',
  professional_services: 'Servicios profesionales',
  education: 'Educación',
  manufacturing: 'Industria y producción',
  other: 'Otro',
};

export const teamSizeLabels: Record<TeamSize, string> = {
  solo: 'Solo yo',
  small: '2 a 10',
  medium: '11 a 50',
  large: '51 a 250',
  enterprise: 'Más de 250',
};

export const toolLabels: Record<CurrentTool, string> = {
  whatsapp: 'WhatsApp',
  email: 'Email',
  spreadsheets: 'Planillas (Excel, Google Sheets)',
  calendar: 'Agenda o calendario',
  management_system: 'Un sistema de gestión',
  paper: 'Papel y anotador',
  other: 'Otra cosa',
};

export const priorityLabels: Record<Priority, string> = {
  appointments: 'Turnos y reservas',
  sales: 'Ventas y pedidos',
  customer_service: 'Atención al cliente',
  billing: 'Cobros y facturación',
  inventory: 'Stock',
  team_tasks: 'Tareas del equipo',
  other: 'Otra cosa',
};

export const assistantExamples: Record<Priority | 'default', string> = {
  appointments:
    'El cliente pide turno por WhatsApp. Reviso la agenda. Le confirmo el horario. El día anterior le mando un recordatorio.',
  sales: 'Entra un pedido. Controlo el stock. Preparo el paquete. Lo envío y le aviso al cliente.',
  customer_service:
    'Llega una consulta. ¿Es un reclamo? La respondo o la derivo. Le aviso al cliente cuando está resuelta.',
  billing: 'Termino el servicio. Armo la factura. Se la mando al cliente. Controlo que haya pagado.',
  inventory: 'Reviso el stock. Si falta algo, hago el pedido al proveedor. Recibo la mercadería. Actualizo la planilla.',
  team_tasks: 'Llega una tarea. La asigno a alguien del equipo. La persona la hace. Reviso que esté terminada.',
  other: 'Recibo el pedido. Lo reviso. Lo resuelvo. Le aviso al cliente.',
  default: 'Recibo el pedido. Lo reviso. Lo resuelvo. Le aviso al cliente.',
};

export const stickyColorLabels: Record<StickyColor, string> = {
  yellow: 'Amarillo',
  green: 'Verde',
  orange: 'Naranja',
  pink: 'Rosa',
  violet: 'Violeta',
  blue: 'Celeste',
};

export const elementKindLabels: Record<BoardElementKind, string> = {
  sticky: 'Nota',
  shape: 'Forma',
  text: 'Texto',
  frame: 'Proceso',
};

/** Textos de accesibilidad del tablero (xyflow), en español. */
export const canvasAriaLabels = {
  'node.a11yDescription.default':
    'Enter o espacio para seleccionar. Suprimir para eliminar. Escape para cancelar.',
  'node.a11yDescription.keyboardDisabled':
    'Enter o espacio para seleccionar. Después, las flechas mueven el elemento. Suprimir para eliminar. Escape para cancelar.',
  'node.a11yDescription.ariaLiveMessage': ({ direction, x, y }: { direction: string; x: number; y: number }) =>
    `Elemento movido hacia ${direction}. Nueva posición: x ${Math.round(x)}, y ${Math.round(y)}`,
  'edge.a11yDescription.default':
    'Enter o espacio para seleccionar la flecha. Suprimir para eliminarla. Escape para cancelar.',
  'controls.ariaLabel': 'Controles del tablero',
  'controls.zoomIn.ariaLabel': 'Acercar',
  'controls.zoomOut.ariaLabel': 'Alejar',
  'controls.fitView.ariaLabel': 'Ver todo',
  'controls.interactive.ariaLabel': 'Bloquear o desbloquear el tablero',
  'minimap.ariaLabel': 'Minimapa',
  'handle.ariaLabel': 'Punto de conexión',
};
