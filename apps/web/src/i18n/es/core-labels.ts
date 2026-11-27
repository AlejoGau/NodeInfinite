import type {
  BoardElementKind,
  CurrentTool,
  Industry,
  Priority,
  StickyColor,
  TeamSize,
} from '@nodeinfinite/contracts';

/**
 * Listas de opciones y textos de accesibilidad del tablero.
 * Son `Record<...>` para que el compilador exija un texto por cada valor.
 */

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
