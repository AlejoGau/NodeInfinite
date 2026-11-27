import { createCatalogIndex, type CatalogNodeType, type NodeCatalog } from '@nodeinfinite/contracts';

/**
 * Catálogo de prueba escrito a mano en el dialecto de parámetros (ADR-0016), con la forma que genera buildCatalog:
 * seis tipos que cubren puertos estáticos y dinámicos, salida desde un parámetro, expresiones, showWhen,
 * requiredWhenShown, autoId, uniqueBy, credenciales y política por defecto. Los tests de la interfaz no dependen así
 * del catálogo real, que cambia cuando cambian los nodos.
 */

/** Lo que emite z.toJSONSchema para z.email(): con `format`, el validador ignora `pattern`. */
const EMAIL_PATTERN =
  "^(?:[A-Za-z0-9_'+\\-]+\\.)*[A-Za-z0-9_'+\\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\\-]*\\.)+[A-Za-z]{2,}$";
/** Lo que emite z.toJSONSchema para z.iso.datetime(). */
const DATE_TIME_PATTERN =
  '^(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))T(?:(?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:Z))$';
const MAX_SAFE_INTEGER = 9007199254740991;

const MAIN_INPUT: CatalogNodeType['inputs'] = { kind: 'static', ports: [{ name: 'main', label: 'Entrada' }] };
const MAIN_OUTPUT: CatalogNodeType['outputs'] = { kind: 'static', ports: [{ name: 'main' }] };

const manualTrigger: CatalogNodeType = {
  type: 'core.manualTrigger',
  version: 1,
  category: 'trigger',
  display: {
    name: 'Disparador manual',
    description: 'Empieza el proceso cuando alguien lo inicia a mano. Sirve para probar.',
    icon: 'hand',
    keywords: ['manual', 'a mano', 'botón', 'probar', 'iniciar', 'empezar', 'lanzar'],
    businessSummary: 'Empieza cuando alguien lo inicia a mano',
  },
  credentials: [],
  parameters: { type: 'object', properties: {} },
  inputs: { kind: 'static', ports: [] },
  outputs: MAIN_OUTPUT,
  output: { kind: 'static', schema: {} },
  sideEffects: 'none',
  container: false,
  supportsErrorPort: false,
};

const sendEmail: CatalogNodeType = {
  type: 'core.sendEmail',
  version: 1,
  category: 'action',
  display: {
    name: 'Enviar email',
    description: 'Envía un email con el asunto y el mensaje que elijas.',
    icon: 'mail',
    keywords: [
      'email',
      'mail',
      'correo',
      'mandar',
      'enviar',
      'avisar',
      'notificar',
      'mensaje',
      'recordatorio',
    ],
    businessSummary: 'Envía un email a {{ parameters.to }}',
  },
  credentials: [{ name: 'smtp', type: 'smtp', required: true }],
  parameters: {
    type: 'object',
    properties: {
      to: { type: 'string', format: 'email', pattern: EMAIL_PATTERN, title: 'Para', 'x-expression': true },
      subject: { type: 'string', minLength: 1, maxLength: 300, title: 'Asunto', 'x-expression': true },
      body: {
        type: 'string',
        minLength: 1,
        maxLength: 50_000,
        title: 'Mensaje',
        'x-expression': true,
        'x-ui': { widget: 'textarea' },
      },
    },
    required: ['to', 'subject', 'body'],
  },
  inputs: MAIN_INPUT,
  outputs: MAIN_OUTPUT,
  output: {
    kind: 'static',
    schema: {
      type: 'object',
      properties: { messageId: { type: 'string' } },
      required: ['messageId'],
      additionalProperties: false,
    },
  },
  sideEffects: 'non-idempotent',
  defaultPolicy: {
    retry: { maxAttempts: 3, backoff: 'exponential', initialDelayMs: 2000 },
    timeoutMs: 30_000,
    onError: 'fail',
  },
  container: false,
  supportsErrorPort: true,
};

const CONDITION_OPERATOR_LABELS = {
  equals: 'Es igual a',
  notEquals: 'Es distinto de',
  greaterThan: 'Es mayor que',
  greaterOrEqual: 'Es mayor o igual que',
  lessThan: 'Es menor que',
  lessOrEqual: 'Es menor o igual que',
  contains: 'Contiene',
  notContains: 'No contiene',
  isEmpty: 'Está vacío',
  isNotEmpty: 'No está vacío',
  isTrue: 'Es verdadero',
  isFalse: 'Es falso',
};

const condition: CatalogNodeType = {
  type: 'core.condition',
  version: 1,
  category: 'logic',
  display: {
    name: 'Condición',
    description: 'Sigue por «Sí» o por «No» según se cumplan las reglas.',
    icon: 'git-branch',
    keywords: [
      'si',
      'condición',
      'decidir',
      'decisión',
      'hay',
      'verificar',
      'revisar',
      'controlar',
      'comprobar',
    ],
    businessSummary: 'Decide si se cumple la condición',
  },
  credentials: [],
  parameters: {
    type: 'object',
    properties: {
      combine: {
        type: 'string',
        enum: ['all', 'any'],
        default: 'all',
        title: 'Cómo combinar las reglas',
        'x-ui': { enumLabels: { all: 'Se cumplen todas', any: 'Se cumple alguna' } },
      },
      rules: {
        type: 'array',
        minItems: 1,
        maxItems: 20,
        title: 'Reglas',
        'x-ui': { itemTitle: 'Regla', addLabel: 'Agregar regla' },
        items: {
          type: 'object',
          properties: {
            left: { title: 'Valor', 'x-expression': true },
            operator: {
              type: 'string',
              enum: Object.keys(CONDITION_OPERATOR_LABELS),
              default: 'equals',
              title: 'Operador',
              'x-ui': { enumLabels: CONDITION_OPERATOR_LABELS },
            },
            right: {
              title: 'Comparar con',
              'x-expression': true,
              'x-ui': {
                showWhen: { field: 'operator', notIn: ['isEmpty', 'isNotEmpty', 'isTrue', 'isFalse'] },
                requiredWhenShown: true,
              },
            },
          },
          required: ['left'],
        },
      },
    },
    required: ['rules'],
  },
  inputs: MAIN_INPUT,
  outputs: {
    kind: 'static',
    ports: [
      { name: 'true', label: 'Sí' },
      { name: 'false', label: 'No' },
    ],
  },
  output: {
    kind: 'static',
    schema: {
      type: 'object',
      properties: { result: { type: 'boolean' } },
      required: ['result'],
      additionalProperties: false,
    },
  },
  sideEffects: 'none',
  container: false,
  supportsErrorPort: true,
};

const switchNode: CatalogNodeType = {
  type: 'core.switch',
  version: 1,
  category: 'logic',
  display: {
    name: 'Switch',
    description: 'Elige un camino según un valor: una salida por caso y otra si ninguno coincide.',
    icon: 'split',
    keywords: ['según', 'casos', 'opciones', 'tipo', 'elegir', 'clasificar', 'derivar'],
    businessSummary: 'Elige un camino según {{ parameters.value }}',
  },
  credentials: [],
  parameters: {
    type: 'object',
    properties: {
      value: { title: 'Valor a comparar', 'x-expression': true },
      cases: {
        type: 'array',
        minItems: 1,
        maxItems: 20,
        title: 'Casos',
        'x-ui': { itemTitle: 'Caso', addLabel: 'Agregar caso' },
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', title: 'Identificador', 'x-ui': { widget: 'hidden', autoId: true } },
            label: { type: 'string', maxLength: 60, default: '', title: 'Nombre de la salida' },
            equals: { title: 'Es igual a', 'x-expression': true },
          },
          required: ['id', 'equals'],
        },
      },
    },
    required: ['value', 'cases'],
  },
  inputs: MAIN_INPUT,
  outputs: {
    kind: 'fromParameter',
    parameter: 'cases',
    nameField: 'id',
    labelField: 'label',
    fallbackLabel: 'Caso {n}',
    prefix: 'case:',
    before: [],
    after: [{ name: 'fallback', label: 'Ninguno coincide' }],
    maxPorts: 20,
  },
  output: {
    kind: 'static',
    schema: {
      type: 'object',
      properties: { value: {}, matchedCase: {} },
      required: ['value', 'matchedCase'],
      additionalProperties: false,
    },
  },
  sideEffects: 'none',
  container: false,
  supportsErrorPort: true,
};

const DURATION_ONLY = { field: 'mode', in: ['duration'] };

const wait: CatalogNodeType = {
  type: 'core.wait',
  version: 1,
  category: 'logic',
  display: {
    name: 'Esperar',
    description: 'Espera un tiempo o hasta una fecha antes de seguir.',
    icon: 'hourglass',
    keywords: [
      'esperar',
      'espera',
      'después',
      'más tarde',
      'al otro día',
      'antes',
      'pausa',
      'demora',
      'día anterior',
    ],
    businessSummary: 'Espera antes de seguir',
  },
  credentials: [],
  parameters: {
    type: 'object',
    properties: {
      mode: {
        type: 'string',
        enum: ['duration', 'until'],
        default: 'duration',
        title: 'Cómo esperar',
        'x-ui': { widget: 'radio', enumLabels: { duration: 'Un tiempo', until: 'Hasta una fecha' } },
      },
      amount: {
        type: 'integer',
        minimum: 1,
        maximum: MAX_SAFE_INTEGER,
        default: 1,
        title: 'Cantidad',
        'x-expression': true,
        'x-ui': { showWhen: DURATION_ONLY, requiredWhenShown: true },
      },
      unit: {
        type: 'string',
        enum: ['minutes', 'hours', 'days'],
        default: 'hours',
        title: 'Unidad',
        'x-ui': { enumLabels: { minutes: 'Minutos', hours: 'Horas', days: 'Días' }, showWhen: DURATION_ONLY },
      },
      until: {
        type: 'string',
        format: 'date-time',
        pattern: DATE_TIME_PATTERN,
        title: 'Hasta',
        'x-expression': true,
        'x-ui': { showWhen: { field: 'mode', in: ['until'] }, requiredWhenShown: true },
      },
    },
  },
  inputs: MAIN_INPUT,
  outputs: MAIN_OUTPUT,
  output: {
    kind: 'static',
    schema: {
      type: 'object',
      properties: { resumedAt: { type: 'string', format: 'date-time', pattern: DATE_TIME_PATTERN } },
      required: ['resumedAt'],
      additionalProperties: false,
    },
  },
  sideEffects: 'none',
  container: false,
  supportsErrorPort: true,
};

const setFields: CatalogNodeType = {
  type: 'core.setFields',
  version: 1,
  category: 'data',
  display: {
    name: 'Definir campos',
    description: 'Arma un objeto con los campos y valores que definas.',
    icon: 'braces',
    keywords: ['datos', 'campos', 'armar', 'preparar', 'guardar', 'variable', 'calcular', 'definir'],
    businessSummary: 'Prepara los datos del paso',
  },
  credentials: [],
  parameters: {
    type: 'object',
    properties: {
      fields: {
        type: 'array',
        minItems: 1,
        maxItems: 50,
        title: 'Campos',
        'x-ui': { uniqueBy: 'name', itemTitle: 'Campo', addLabel: 'Agregar campo' },
        items: {
          type: 'object',
          properties: {
            name: { type: 'string', pattern: '^[a-zA-Z_][a-zA-Z0-9_]*$', title: 'Nombre' },
            value: { title: 'Valor', 'x-expression': true },
          },
          required: ['name', 'value'],
        },
      },
      includeInput: { type: 'boolean', default: false, title: 'Incluir los datos que llegan' },
    },
    required: ['fields'],
  },
  inputs: MAIN_INPUT,
  outputs: MAIN_OUTPUT,
  output: { kind: 'fromParameter', parameter: 'fields', nameField: 'name' },
  sideEffects: 'none',
  container: false,
  supportsErrorPort: true,
};

/** En el orden de buildCatalog: categoría (orden de NODE_CATEGORIES), después type. */
export const fixtureCatalog: NodeCatalog = {
  formatVersion: 1,
  hash: 'fixture-catalog-0001',
  nodeTypes: [manualTrigger, sendEmail, condition, switchNode, wait, setFields],
};

export const fixtureCatalogIndex = createCatalogIndex(fixtureCatalog);
