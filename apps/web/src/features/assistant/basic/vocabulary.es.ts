/**
 * Vocabulario en español del modo básico. Es lógica de idioma, no texto de interfaz:
 * otro idioma tendría su propio archivo de vocabulario.
 */

/** Palabras que marcan el paso siguiente dentro de una misma oración. */
export const SEQUENCE_CONNECTORS = [
  'y después',
  'y despues',
  'y luego',
  'y entonces',
  'después',
  'despues',
  'luego',
  'entonces',
  'finalmente',
  'al final',
  'por último',
  'por ultimo',
  'a continuación',
  'a continuacion',
  'más tarde',
  'mas tarde',
];

/** Palabras que sobran al principio de un paso. */
export const LEADING_FILLERS = ['y', 'e', 'que', 'primero', 'cuando', 'al principio', 'para empezar', 'entonces'];

/** Un paso que empieza así es una decisión. */
export const DECISION_PREFIXES = ['si ', '¿'];

/** Nombre del proceso según lo que se menciona. El primero que coincide gana. */
export const PROCESS_NAME_HINTS: ReadonlyArray<{ pattern: RegExp; name: string }> = [
  { pattern: /\b(turno|turnos|reserva|reservas|cita|citas|agenda)\b/i, name: 'Turnos y reservas' },
  { pattern: /\b(pedido|pedidos|venta|ventas|compra|compras|env[ií]o)\b/i, name: 'Ventas y pedidos' },
  { pattern: /\b(factura|facturas|facturaci[oó]n|cobro|cobros|pago|pagos)\b/i, name: 'Cobros y facturación' },
  { pattern: /\b(stock|inventario|mercader[ií]a|proveedor|proveedores)\b/i, name: 'Stock' },
  { pattern: /\b(reclamo|reclamos|consulta|consultas|atenci[oó]n)\b/i, name: 'Atención al cliente' },
  { pattern: /\b(empleado|empleados|tarea|tareas|equipo)\b/i, name: 'Tareas del equipo' },
];

export const DEFAULT_PROCESS_NAME = 'Nuevo proceso';
