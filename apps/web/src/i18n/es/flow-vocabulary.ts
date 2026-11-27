import type {
  DiagnosticSeverity,
  ExpressionSyntaxReason,
  FlowDiagnosticCode,
  NodeCategory,
  StepStatus,
  StringFormat,
} from '@nodeinfinite/contracts';
import type { ArgumentKind } from '@nodeinfinite/expressions';

/**
 * Vocabulario del flujo que comparten la vista técnica y la vista negocio: categorías, estados de los pasos y los
 * textos de los diagnósticos. No tiene claves de `t()`: son `Record` para que el compilador exija un texto por valor.
 * Los diagnósticos se arman con describeDiagnostic (../describe-diagnostic.ts), que completa los marcadores.
 */

export const nodeCategoryLabels: Record<NodeCategory, string> = {
  trigger: 'Disparador',
  action: 'Acción',
  logic: 'Lógica',
  human: 'Persona',
  data: 'Datos',
  subprocess: 'Subproceso',
};

export const stepStatusLabels: Record<StepStatus, string> = {
  documentation: 'Documentación',
  automationRequested: 'A automatizar',
  inProgress: 'En construcción',
  automated: 'Automatizado',
  waitingForPerson: 'Esperando a una persona',
  withProblems: 'Con problemas',
};

export const diagnosticSeverityLabels: Record<DiagnosticSeverity, string> = {
  error: 'Error',
  warning: 'Advertencia',
};

/** Misma unión que WorkspaceView (app/navigation.ts). */
export const workspaceViewLabels: Record<'board' | 'flow', string> = {
  board: 'Negocio',
  flow: 'Técnica',
};

/**
 * Un texto por código (docs/12-vista-tecnica.md §6.9). `{field}` y `{node}` no vienen en los params del diagnóstico:
 * los pone quien lo muestra. `{reason}`, `{expected}` y `{limit}` se traducen con los Record de abajo (`{expected}`
 * con argumentKindLabels en FLOW_EXPRESSION_ARGUMENT_TYPE y con parameterTypeLabels en los demás), y
 * FLOW_PARAMETER_FORMAT usa parameterFormatMessages cuando conoce el formato.
 */
export const diagnosticMessages: Record<FlowDiagnosticCode, string> = {
  // Flujo
  FLOW_NO_TRIGGER: 'Falta un disparador activo: es el nodo que hace empezar el proceso.',
  FLOW_TOO_MANY_NODES: 'El flujo tiene {count} nodos y el máximo es {max}.',
  FLOW_TOO_MANY_EDGES: 'El flujo tiene {count} conexiones y el máximo es {max}.',
  FLOW_DOCUMENT_ENTRIES_IGNORED: 'Se ignoraron {count} datos dañados del flujo.',

  // Nodo
  FLOW_NODE_KEY_INVALID:
    'La clave «{key}» no es válida: usá minúsculas, números y guiones bajos, empezando por una letra.',
  FLOW_NODE_KEY_DUPLICATE: 'Otro nodo ya usa la clave «{key}».',
  FLOW_NODE_LABEL_EMPTY: 'Este nodo no tiene nombre.',
  FLOW_NODE_TYPE_UNKNOWN: 'El tipo «{type}» no está en el catálogo.',
  FLOW_NODE_TYPE_VERSION_UNKNOWN: 'La versión {version} de «{type}» no está en el catálogo.',
  FLOW_NODE_TYPE_OUTDATED: 'Hay una versión más nueva de este tipo de nodo (la {latest}).',
  FLOW_NODE_PARENT_INVALID: 'Este nodo está dentro de un contenedor que no existe.',
  FLOW_NODE_UNREACHABLE: 'Ningún disparador llega a este nodo: nunca va a correr.',
  FLOW_NODE_PARAMETERS_TOO_LARGE: 'Los parámetros ocupan demasiado: {size} caracteres (el máximo es {max}).',

  // Conexión
  FLOW_EDGE_UNKNOWN_NODE: 'Esta conexión apunta a un nodo que ya no existe.',
  FLOW_EDGE_UNKNOWN_PORT: 'La conexión usa «{port}», que ya no existe en ese nodo.',
  FLOW_EDGE_SELF_LOOP: 'Un nodo no puede conectarse consigo mismo.',
  FLOW_EDGE_INTO_TRIGGER: 'Un disparador no recibe conexiones: es el que empieza el proceso.',
  FLOW_EDGE_DUPLICATE: 'Esta conexión está repetida.',
  FLOW_CYCLE: 'Esta conexión cierra un ciclo entre {size} nodos. Los flujos no vuelven atrás.',

  // Parámetros
  FLOW_PARAMETER_REQUIRED: '«{field}» es obligatorio.',
  FLOW_PARAMETER_TYPE: '«{field}» tiene que ser {expected}.',
  FLOW_PARAMETER_ENUM: 'Elegí una de las opciones de «{field}».',
  FLOW_PARAMETER_TOO_SHORT: '«{field}» tiene que tener al menos {min} caracteres.',
  FLOW_PARAMETER_TOO_LONG: '«{field}» puede tener hasta {max} caracteres.',
  FLOW_PARAMETER_TOO_SMALL: '«{field}» tiene que ser {min} o más.',
  FLOW_PARAMETER_TOO_LARGE: '«{field}» tiene que ser {max} o menos.',
  FLOW_PARAMETER_NOT_INTEGER: '«{field}» tiene que ser un número entero.',
  FLOW_PARAMETER_FORMAT: '«{field}» no tiene el formato esperado.',
  FLOW_PARAMETER_PATTERN: '«{field}» no tiene el formato esperado.',
  FLOW_PARAMETER_TOO_FEW_ITEMS: '«{field}» necesita al menos {min}.',
  FLOW_PARAMETER_TOO_MANY_ITEMS: '«{field}» puede tener hasta {max}.',
  FLOW_PARAMETER_ITEM_ID: 'Un elemento de «{field}» no tiene un identificador válido o está repetido.',
  FLOW_PARAMETER_DUPLICATE_ITEM: '«{value}» está repetido en «{field}».',
  FLOW_PARAMETER_UNKNOWN: 'Este tipo de nodo no usa «{name}»: se va a ignorar.',
  FLOW_PARAMETER_EXPRESSION_NOT_ALLOWED: '«{field}» no acepta expresiones.',
  FLOW_PARAMETER_LOOKS_LIKE_EXPRESSION:
    '«{field}» está en modo Fijo, así que las llaves se usan como texto. ¿Querías una expresión?',
  FLOW_PARAMETER_EXPRESSION_ALWAYS_TEXT:
    'La expresión de «{field}» mezcla texto y datos, así que da texto; el campo espera {expected}.',

  // Credenciales
  FLOW_CREDENTIAL_PENDING:
    'Para publicar, este nodo va a necesitar la credencial «{name}». Las credenciales llegan con el servidor.',
  FLOW_CREDENTIAL_MISSING: 'Falta elegir la credencial «{name}».',

  // Expresiones
  FLOW_EXPRESSION_SYNTAX: 'La expresión de «{field}» tiene un error: {reason}.',
  FLOW_EXPRESSION_LIMIT: 'La expresión de «{field}» es demasiado grande: {limit}.',
  FLOW_EXPRESSION_UNSUPPORTED_OPERATOR: '«{operator}» no existe en las expresiones: usá «{suggestion}».',
  FLOW_EXPRESSION_UNKNOWN_FUNCTION: 'La función «{name}» no existe.',
  FLOW_EXPRESSION_ARGUMENT_COUNT: '«{name}» recibe de {min} a {max} datos, y tiene {got}.',
  FLOW_EXPRESSION_ARGUMENT_TYPE: 'El dato {index} de «{name}» tiene que ser {expected}.',
  FLOW_EXPRESSION_INVALID_TIMEZONE: '«{timezone}» no es una zona horaria conocida.',
  FLOW_EXPRESSION_UNKNOWN_ROOT:
    'No se reconoce «{name}». Las expresiones empiezan por nodes, execution, process o vars.',
  FLOW_EXPRESSION_ROOT_NOT_AVAILABLE: '«{name}» no está disponible acá.',
  FLOW_EXPRESSION_UNKNOWN_CONTEXT_MEMBER: '«{root}» no tiene «{member}».',
  FLOW_EXPRESSION_DYNAMIC_REFERENCE: 'Indicá el nodo con su clave, por ejemplo nodes.recibir_turno.output.',
  FLOW_EXPRESSION_NODE_MEMBER_UNKNOWN: 'Después de la clave del nodo va .output o .status.',
  FLOW_EXPRESSION_UNKNOWN_NODE: 'No hay ningún nodo con la clave «{key}».',
  FLOW_EXPRESSION_AMBIGUOUS_NODE: 'Hay más de un nodo con la clave «{key}».',
  FLOW_EXPRESSION_SELF_REFERENCE: 'Un nodo no puede usar su propia salida.',
  FLOW_EXPRESSION_NOT_ANCESTOR:
    '«{field}» usa datos de «{key}», que corre después o en otra rama. Solo se pueden usar datos de nodos anteriores.',
  FLOW_EXPRESSION_MAYBE_MISSING:
    '«{key}» puede no haber corrido cuando llegue este nodo: está en una rama que quizás no se toma. Usá ?? para un valor por defecto.',
  FLOW_EXPRESSION_REFERENCES_DISABLED: '«{key}» está desactivado: su dato va a faltar.',
  FLOW_EXPRESSION_UNKNOWN_FIELD: 'La salida de «{key}» no tiene el campo «{field}».',
  FLOW_EXPRESSION_UNKNOWN_VARIABLE: 'La variable «{name}» no está definida.',

  // Vínculos
  FLOW_BINDING_ELEMENT_DUPLICATE: 'El paso del tablero tiene más de un vínculo.',
  FLOW_BINDING_NODE_DUPLICATE: 'Un nodo está vinculado a más de un paso del tablero.',
  FLOW_BINDING_NODES_MISSING: 'El vínculo incluye {count} nodos que ya no existen.',
  FLOW_BINDING_ELEMENT_MISSING: 'El paso del tablero vinculado ya no existe.',
  FLOW_BINDING_ELEMENT_OUTSIDE_PROCESS: 'El paso del tablero vinculado quedó fuera de este proceso.',
  FLOW_BINDING_ELEMENT_IS_FRAME: 'El vínculo apunta a un proceso entero, no a un paso.',
};

/** FLOW_PARAMETER_FORMAT según `params.format` (docs/12 §10.15). */
export const parameterFormatMessages: Record<StringFormat, string> = {
  email: '«{field}» tiene que ser un email válido.',
  uri: '«{field}» tiene que ser una dirección web válida (https://…).',
  'date-time': '«{field}» tiene que ser una fecha y hora válidas.',
  date: '«{field}» tiene que ser una fecha válida.',
  time: '«{field}» tiene que ser una hora válida (HH:mm).',
};

/** Lo que espera un campo: `params.expected` de FLOW_PARAMETER_TYPE y FLOW_PARAMETER_EXPRESSION_ALWAYS_TEXT. */
export type ExpectedParameterType = 'text' | 'number' | 'integer' | 'boolean' | 'list' | 'object';

/** Completan «tiene que ser {expected}» y «el campo espera {expected}». */
export const parameterTypeLabels: Record<ExpectedParameterType, string> = {
  text: 'texto',
  number: 'un número',
  integer: 'un número entero',
  boolean: 'sí o no',
  list: 'una lista',
  object: 'un grupo de campos',
};

/**
 * `params.expected` de FLOW_EXPRESSION_ARGUMENT_TYPE: el tipo que pide la firma de la función (docs/12 §5.5), que no
 * es un tipo de parámetro (una fecha o una zona horaria son textos con forma).
 */
export const argumentKindLabels: Record<ArgumentKind, string> = {
  any: 'un dato',
  text: 'texto',
  number: 'un número',
  list: 'una lista',
  textOrList: 'texto o una lista',
  date: 'una fecha',
  timezone: 'una zona horaria',
  datePattern: 'un formato de fecha válido',
};

/** `params.reason` de FLOW_EXPRESSION_SYNTAX (docs/12 §10.15). */
export const expressionSyntaxReasonLabels: Record<ExpressionSyntaxReason, string> = {
  invalidCharacter: 'hay un carácter que no se reconoce',
  unterminatedString: 'falta cerrar un texto entre comillas',
  invalidEscape: 'hay una secuencia con \\ que no existe',
  invalidNumber: 'un número está mal escrito',
  unexpectedToken: 'sobra o falta algo cerca de acá',
  unexpectedEnd: 'la expresión termina antes de tiempo',
  // interpolate solo reemplaza {palabra}: las llaves dobles de este texto quedan como están.
  unclosedInterpolation: 'falta cerrar con }}',
  emptyInterpolation: 'las llaves están vacías',
  chainedComparison: 'no se pueden encadenar comparaciones: usá and',
  callNotAllowed: 'solo se pueden llamar funciones de la lista',
  trailingComma: 'sobra una coma al final',
};

/** `params.limit` de FLOW_EXPRESSION_LIMIT. */
export type ExpressionLimitKind = 'length' | 'depth' | 'interpolations';

/** Completan «es demasiado grande: {limit}»; `{max}` sale de los params del diagnóstico. */
export const expressionLimitLabels: Record<ExpressionLimitKind, string> = {
  length: 'más de {max} caracteres',
  depth: 'más de {max} niveles anidados',
  interpolations: 'más de {max} expresiones',
};

export const diagnosticHints = {
  /** Se suma al mensaje cuando el diagnóstico trae `params.suggestion` y su texto no la usa. */
  didYouMean: '¿Quisiste decir «{suggestion}»?',
} as const;

/** El campo de un mensaje cuando quien lo muestra no sabe su título. */
export const fieldFallbackLabel = 'Este campo';
