import {
  createCatalogIndex,
  FLOW_SCHEMA_VERSION,
  type Binding,
  type BindingId,
  type CatalogNodeType,
  type EdgeId,
  type FlowDefinition,
  type FlowEdge,
  type FlowNode,
  type NodeCatalog,
  type NodeId,
  type ProcessId,
} from '@nodeinfinite/contracts';

/**
 * Catálogo y flujos de prueba propios del paquete, en el dialecto de parámetros (ADR-0016) y con la forma que genera
 * buildCatalog. No dependen del catálogo real (que cambia con los nodos) ni de apps/web.
 */

const EMAIL_PATTERN =
  "^(?:[A-Za-z0-9_'+\\-]+\\.)*[A-Za-z0-9_'+\\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\\-]*\\.)+[A-Za-z]{2,}$";
const MAIN_INPUT: CatalogNodeType['inputs'] = { kind: 'static', ports: [{ name: 'main', label: 'Entrada' }] };
const MAIN_OUTPUT: CatalogNodeType['outputs'] = { kind: 'static', ports: [{ name: 'main' }] };

function display(name: string, businessSummary: string, icon = 'braces'): CatalogNodeType['display'] {
  return { name, description: `${name}.`, icon, keywords: [name.toLowerCase()], businessSummary };
}

const baseNode = {
  credentials: [],
  inputs: MAIN_INPUT,
  outputs: MAIN_OUTPUT,
  sideEffects: 'none',
  container: false,
  supportsErrorPort: true,
} as const satisfies Partial<CatalogNodeType>;

export const manualTrigger: CatalogNodeType = {
  ...baseNode,
  type: 'core.manualTrigger',
  version: 1,
  category: 'trigger',
  display: display('Disparador manual', 'Empieza cuando alguien lo inicia a mano', 'hand'),
  parameters: { type: 'object', properties: {} },
  inputs: { kind: 'static', ports: [] },
  output: { kind: 'static', schema: {} },
  supportsErrorPort: false,
};

export const sendEmail: CatalogNodeType = {
  ...baseNode,
  type: 'core.sendEmail',
  version: 1,
  category: 'action',
  display: display('Enviar email', 'Envía un email a {{ parameters.to }}', 'mail'),
  credentials: [{ name: 'smtp', type: 'smtp', required: true }],
  parameters: {
    type: 'object',
    properties: {
      to: { type: 'string', format: 'email', pattern: EMAIL_PATTERN, title: 'Para', 'x-expression': true },
      subject: { type: 'string', minLength: 1, maxLength: 300, title: 'Asunto', 'x-expression': true },
      body: { type: 'string', minLength: 1, maxLength: 50_000, title: 'Mensaje', 'x-expression': true },
    },
    required: ['to', 'subject', 'body'],
  },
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
  defaultPolicy: { retry: { maxAttempts: 3, backoff: 'exponential', initialDelayMs: 2000 }, onError: 'fail' },
};

export const condition: CatalogNodeType = {
  ...baseNode,
  type: 'core.condition',
  version: 1,
  category: 'logic',
  display: display('Condición', 'Decide si {{ parameters.combine }} las reglas se cumplen', 'git-branch'),
  parameters: {
    type: 'object',
    properties: {
      combine: {
        type: 'string',
        enum: ['all', 'any'],
        default: 'all',
        title: 'Cómo combinar las reglas',
        'x-ui': { enumLabels: { all: 'todas', any: 'alguna de' } },
      },
      rules: {
        type: 'array',
        minItems: 1,
        maxItems: 20,
        title: 'Reglas',
        'x-ui': { itemTitle: 'Regla' },
        items: {
          type: 'object',
          properties: {
            left: { title: 'Valor', 'x-expression': true },
            operator: {
              type: 'string',
              enum: ['equals', 'isEmpty', 'isNotEmpty'],
              default: 'equals',
              title: 'Operador',
            },
            right: {
              title: 'Comparar con',
              'x-expression': true,
              'x-ui': {
                showWhen: { field: 'operator', notIn: ['isEmpty', 'isNotEmpty'] },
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
  outputs: {
    kind: 'static',
    ports: [
      { name: 'true', label: 'Sí' },
      { name: 'false', label: 'No' },
    ],
  },
  output: {
    kind: 'static',
    schema: { type: 'object', properties: { result: { type: 'boolean' } }, required: ['result'] },
  },
};

export const switchNode: CatalogNodeType = {
  ...baseNode,
  type: 'core.switch',
  version: 1,
  category: 'logic',
  display: display('Switch', 'Elige un camino según {{ parameters.value }}', 'split'),
  parameters: {
    type: 'object',
    properties: {
      value: { title: 'Valor a comparar', 'x-expression': true },
      cases: {
        type: 'array',
        minItems: 1,
        maxItems: 20,
        title: 'Casos',
        'x-ui': { itemTitle: 'Caso' },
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
  outputs: {
    kind: 'fromParameter',
    parameter: 'cases',
    nameField: 'id',
    labelField: 'label',
    fallbackLabel: 'Caso {n}',
    prefix: 'case:',
    before: [],
    after: [{ name: 'fallback', label: 'Ninguno coincide' }],
    maxPorts: 3,
  },
  output: {
    kind: 'static',
    schema: {
      type: 'object',
      properties: { value: {}, matchedCase: {} },
      required: ['value', 'matchedCase'],
    },
  },
};

const DURATION_ONLY = { field: 'mode', in: ['duration'] };

export const wait: CatalogNodeType = {
  ...baseNode,
  type: 'core.wait',
  version: 1,
  category: 'logic',
  display: display('Esperar', 'Espera {{ parameters.amount }} {{ parameters.unit }}', 'hourglass'),
  parameters: {
    type: 'object',
    properties: {
      mode: { type: 'string', enum: ['duration', 'until'], default: 'duration', title: 'Cómo esperar' },
      amount: {
        type: 'integer',
        minimum: 1,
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
        'x-ui': { enumLabels: { minutes: 'minutos', hours: 'horas', days: 'días' }, showWhen: DURATION_ONLY },
      },
      until: {
        type: 'string',
        format: 'date-time',
        title: 'Hasta',
        'x-expression': true,
        'x-ui': { showWhen: { field: 'mode', in: ['until'] }, requiredWhenShown: true },
      },
    },
  },
  output: { kind: 'static', schema: { type: 'object', properties: { resumedAt: { type: 'string' } } } },
};

export const setFields: CatalogNodeType = {
  ...baseNode,
  type: 'core.setFields',
  version: 1,
  category: 'data',
  display: display('Definir campos', 'Prepara los datos del paso'),
  parameters: {
    type: 'object',
    properties: {
      fields: {
        type: 'array',
        minItems: 1,
        maxItems: 50,
        title: 'Campos',
        'x-ui': { uniqueBy: 'name', itemTitle: 'Campo' },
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
  output: { kind: 'fromParameter', parameter: 'fields', nameField: 'name' },
};

/** Objetos con claves libres (`properties: {}` + `additionalProperties`) y valores que pueden ser null (sin `type`). */
export const httpRequest: CatalogNodeType = {
  ...baseNode,
  type: 'core.httpRequest',
  version: 1,
  category: 'action',
  display: display('Llamar a una API', 'Llama a {{ parameters.url }} con {{ parameters.method }}', 'globe'),
  parameters: {
    type: 'object',
    properties: {
      method: { type: 'string', enum: ['GET', 'POST'], default: 'GET', title: 'Método' },
      url: { type: 'string', format: 'uri', title: 'Dirección', 'x-expression': true },
      headers: {
        type: 'object',
        properties: {},
        propertyNames: { type: 'string' },
        additionalProperties: { type: 'string', 'x-expression': true },
        title: 'Encabezados',
      },
      body: { title: 'Cuerpo', 'x-expression': true },
    },
    required: ['url'],
  },
  output: {
    kind: 'static',
    schema: {
      type: 'object',
      properties: {
        status: { type: 'integer' },
        body: {},
        headers: { type: 'object', properties: {}, additionalProperties: { type: 'string' } },
        items: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' } } } },
      },
      required: ['status', 'body', 'headers'],
    },
  },
  sideEffects: 'non-idempotent',
};

/** Un campo por regla de la tabla del §6.3. */
export const kitchenSink: CatalogNodeType = {
  ...baseNode,
  type: 'test.kitchenSink',
  version: 1,
  category: 'data',
  display: display('Banco de pruebas', 'Prueba {{ parameters.choice }} con {{ parameters.tags }}'),
  parameters: {
    type: 'object',
    properties: {
      text: { type: 'string', minLength: 2, maxLength: 5, title: 'Texto', 'x-expression': true },
      code: { type: 'string', pattern: '^[A-Z]+$' },
      choice: { type: 'string', enum: ['a', 'b'], 'x-ui': { enumLabels: { a: 'Opción A', b: 'Opción B' } } },
      count: { type: 'integer', minimum: 1, maximum: 10, 'x-expression': true },
      ratio: { type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 1 },
      flag: { type: 'boolean', 'x-expression': true },
      tags: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 2 },
      day: { type: 'string', format: 'date' },
      hour: { type: 'string', format: 'time' },
      website: { type: 'string', format: 'uri' },
      moment: { type: 'string', format: 'date-time' },
      mail: { type: 'string', format: 'email', pattern: '^nunca$' },
      fixedOnly: { type: 'string', title: 'Solo fijo' },
      settings: {
        type: 'object',
        properties: { retries: { type: 'integer', minimum: 0 } },
        additionalProperties: false,
      },
      labels: { type: 'object', properties: {}, additionalProperties: { type: 'string' } },
      extra: { title: 'Cualquier cosa' },
      fecha_turno: { type: 'string' },
    },
    required: ['text'],
  },
};

export const legacyV1: CatalogNodeType = {
  ...baseNode,
  type: 'test.legacy',
  version: 1,
  category: 'action',
  display: display('Viejo', 'Hace algo'),
  parameters: { type: 'object', properties: {} },
};
export const legacyV2: CatalogNodeType = { ...legacyV1, version: 2 };

export const groupNode: CatalogNodeType = {
  ...baseNode,
  type: 'test.group',
  version: 1,
  category: 'logic',
  display: display('Grupo', 'Agrupa nodos'),
  parameters: { type: 'object', properties: {} },
  container: true,
};

export const fixtureCatalog: NodeCatalog = {
  formatVersion: 1,
  hash: 'flow-rules-fixture-0001',
  nodeTypes: [
    manualTrigger,
    sendEmail,
    httpRequest,
    legacyV1,
    legacyV2,
    condition,
    switchNode,
    wait,
    groupNode,
    setFields,
    kitchenSink,
  ],
};
export const fixtureCatalogIndex = createCatalogIndex(fixtureCatalog);

// ---------------------------------------------------------------------------------------------------------------
// Constructores

export const nodeId = (id: string): NodeId => id as NodeId;
export const edgeId = (id: string): EdgeId => id as EdgeId;
export const bindingId = (id: string): BindingId => id as BindingId;
export const processId = (id: string): ProcessId => id as ProcessId;

export function makeNode(
  id: string,
  nodeType: CatalogNodeType,
  overrides: Partial<Omit<FlowNode, 'id'>> = {},
): FlowNode {
  return {
    id: nodeId(id),
    key: id,
    type: nodeType.type,
    typeVersion: nodeType.version,
    label: nodeType.display.name,
    parameters: {},
    position: { x: 0, y: 0 },
    ...overrides,
  };
}

export function makeEdge(
  id: string,
  source: string,
  target: string,
  sourcePort = 'main',
  targetPort = 'main',
): FlowEdge {
  return {
    id: edgeId(id),
    source: { nodeId: nodeId(source), port: sourcePort },
    target: { nodeId: nodeId(target), port: targetPort },
  };
}

export function makeBinding(elementId: string, nodeIds: readonly string[], id = `b_${elementId}`): Binding {
  return { id: bindingId(id), elementId, nodeIds: nodeIds.map(nodeId) };
}

export function makeFlow(parts: Partial<Omit<FlowDefinition, 'schemaVersion'>> = {}): FlowDefinition {
  return { schemaVersion: FLOW_SCHEMA_VERSION, nodes: [], edges: [], bindings: [], settings: {}, ...parts };
}

const expr = (template: string): { $expr: string } => ({ $expr: template });

/**
 * Turnos: recibir_turno → preparar_datos → hay_lugar → (Sí) confirmar_turno / (No) avisar_sin_lugar.
 * En borrador solo da las credenciales pendientes de los dos emails.
 */
export function appointmentFlow(): FlowDefinition {
  return makeFlow({
    nodes: [
      makeNode('recibir_turno', manualTrigger, { label: 'Recibir turno', position: { x: 0, y: 0 } }),
      makeNode('preparar_datos', setFields, {
        label: 'Preparar datos',
        position: { x: 0, y: 100 },
        parameters: {
          fields: [
            { name: 'cliente', value: expr('{{ nodes.recibir_turno.output.cliente }}') },
            { name: 'email', value: expr('{{ nodes.recibir_turno.output.email }}') },
          ],
          includeInput: false,
        },
      }),
      makeNode('hay_lugar', condition, {
        label: '¿Hay lugar?',
        position: { x: 0, y: 200 },
        parameters: {
          combine: 'all',
          rules: [{ left: expr('{{ nodes.preparar_datos.output.cliente }}'), operator: 'isNotEmpty' }],
        },
      }),
      makeNode('confirmar_turno', sendEmail, {
        label: 'Confirmar turno',
        position: { x: -100, y: 300 },
        parameters: {
          to: expr('{{ nodes.preparar_datos.output.email }}'),
          subject: 'Turno confirmado',
          body: expr('Hola {{ nodes.preparar_datos.output.cliente }}, tu turno está confirmado.'),
        },
      }),
      makeNode('avisar_sin_lugar', sendEmail, {
        label: 'Avisar que no hay lugar',
        position: { x: 100, y: 300 },
        parameters: {
          to: expr('{{ nodes.preparar_datos.output.email }}'),
          subject: 'Sin lugar',
          body: 'No hay turnos disponibles.',
        },
      }),
    ],
    edges: [
      makeEdge('e1', 'recibir_turno', 'preparar_datos'),
      makeEdge('e2', 'preparar_datos', 'hay_lugar'),
      makeEdge('e3', 'hay_lugar', 'confirmar_turno', 'true'),
      makeEdge('e4', 'hay_lugar', 'avisar_sin_lugar', 'false'),
    ],
    bindings: [
      makeBinding('sticky_recibir', ['recibir_turno']),
      makeBinding('sticky_confirmar', ['confirmar_turno']),
    ],
  });
}

/** Una cadena de `length` nodos detrás de un disparador, con `expressionsPerNode` referencias al anterior. */
export function chainFlow(length: number, expressionsPerNode = 2): FlowDefinition {
  const nodes: FlowNode[] = [makeNode('n0000', manualTrigger, { position: { x: 0, y: 0 } })];
  const edges: FlowEdge[] = [];
  for (let index = 1; index < length; index++) {
    const id = `n${String(index).padStart(4, '0')}`;
    const previous = `n${String(index - 1).padStart(4, '0')}`;
    nodes.push(
      makeNode(id, setFields, {
        position: { x: 0, y: index * 100 },
        parameters: {
          fields: Array.from({ length: expressionsPerNode }, (_, field) => ({
            name: `campo_${field}`,
            value: expr(
              `{{ nodes.${previous}.output.campo_${field} }} y {{ upper(nodes.${previous}.status) }}`,
            ),
          })),
        },
      }),
    );
    edges.push(makeEdge(`e${String(index).padStart(4, '0')}`, previous, id));
  }
  return makeFlow({ nodes, edges });
}
