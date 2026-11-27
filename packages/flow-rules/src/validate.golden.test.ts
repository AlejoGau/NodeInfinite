import type {
  DiagnosticFix,
  DiagnosticTarget,
  FlowDefinition,
  FlowDiagnostic,
  FlowDiagnosticCode,
  FlowEdge,
  FlowNode,
  ParameterPath,
} from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';

import {
  condition,
  edgeId,
  fixtureCatalogIndex,
  groupNode,
  httpRequest,
  kitchenSink,
  legacyV1,
  makeBinding,
  makeEdge,
  makeFlow,
  makeNode,
  manualTrigger,
  nodeId,
  processId,
  sendEmail,
  setFields,
  wait,
} from './test-fixtures';
import { validateFlow, type ValidateFlowOptions } from './validate';

/**
 * Un flujo por regla del §6.7 de docs/12, con el resultado completo esperado (código, severidad, objetivo, params y
 * arreglo), y uno combinado al final. Los flujos parten de un disparador `t` y nodos sin advertencias propias.
 */

type Expected = Omit<FlowDiagnostic, 'id'>;
type Params = FlowDiagnostic['params'];

const error = (
  code: FlowDiagnosticCode,
  target: DiagnosticTarget,
  params: Params = {},
  fix?: DiagnosticFix,
): Expected =>
  fix === undefined
    ? { code, severity: 'error', target, params }
    : { code, severity: 'error', target, params, fix };
const warning = (
  code: FlowDiagnosticCode,
  target: DiagnosticTarget,
  params: Params = {},
  fix?: DiagnosticFix,
): Expected =>
  fix === undefined
    ? { code, severity: 'warning', target, params }
    : { code, severity: 'warning', target, params, fix };

const FLOW: DiagnosticTarget = { kind: 'flow' };
const N = (
  id: string,
  parameterPath?: ParameterPath,
  span?: { start: number; end: number },
): DiagnosticTarget => ({
  kind: 'node',
  nodeId: nodeId(id),
  ...(parameterPath === undefined ? {} : { parameterPath }),
  ...(span === undefined ? {} : { span }),
});
const E = (id: string): DiagnosticTarget => ({ kind: 'edge', edgeId: edgeId(id) });
const B = (elementId: string): DiagnosticTarget => ({ kind: 'binding', elementId });
const removeEdge = (id: string): DiagnosticFix => ({ kind: 'removeEdge', edgeId: edgeId(id) });
const editKey = (id: string): DiagnosticFix => ({ kind: 'editKey', nodeId: nodeId(id) });
const unbind = (elementId: string): DiagnosticFix => ({ kind: 'unbindElement', elementId });

/** Tramo de `text` dentro de `template` (la primera aparición desde `from`). */
function at(template: string, text: string, from = 0): { start: number; end: number } {
  const start = template.indexOf(text, from);
  if (start < 0) throw new Error(`«${text}» no está en «${template}»`);
  return { start, end: start + text.length };
}

const expr = (template: string) => ({ $expr: template });
const trigger = () => makeNode('t', manualTrigger, { label: 'Inicio' });
/** Un nodo que no produce diagnósticos propios (Esperar, con sus defaults). */
const plain = (id: string, overrides: Partial<Omit<FlowNode, 'id'>> = {}) => makeNode(id, wait, overrides);
/** Un nodo con un campo de texto que acepta expresiones. */
const usesTemplate = (id: string, template: string, overrides: Partial<Omit<FlowNode, 'id'>> = {}) =>
  makeNode(id, kitchenSink, { parameters: { text: expr(template) }, ...overrides });
const flow = (nodes: FlowNode[], edges: FlowEdge[] = [], parts: Partial<FlowDefinition> = {}) =>
  makeFlow({ nodes, edges, ...parts });

type GoldenCase = {
  readonly rule: string;
  readonly definition: FlowDefinition;
  readonly options?: Partial<ValidateFlowOptions>;
  readonly expected: readonly Expected[];
};

function manyEdgesFlow(): FlowDefinition {
  const nodes = [
    trigger(),
    ...Array.from({ length: 90 }, (_, index) => plain(`a${String(index).padStart(2, '0')}`)),
  ];
  const edges: FlowEdge[] = [];
  nodes.forEach((source, i) =>
    nodes
      .slice(i + 1)
      .forEach((target) => edges.push(makeEdge(`e_${source.id}_${target.id}`, source.id, target.id))),
  );
  return flow(nodes, edges);
}

const syntaxTemplate = '{{ 1 + }}';
const unknownNodeTemplate = '{{ nodes.tt.output }}';
const varsTemplate = '{{ vars.token }} {{ vars.otra }}';

const GOLDEN: readonly GoldenCase[] = [
  // 1. Documento y límites
  {
    rule: '1 · entradas ignoradas al leer',
    definition: flow([trigger()]),
    options: { ignoredEntries: 2 },
    expected: [warning('FLOW_DOCUMENT_ENTRIES_IGNORED', FLOW, { count: 2 })],
  },
  {
    rule: '1 · más de MAX_FLOW_NODES nodos',
    definition: flow(
      Array.from({ length: 1001 }, (_, index) =>
        makeNode(`t${String(index).padStart(4, '0')}`, manualTrigger),
      ),
    ),
    expected: [error('FLOW_TOO_MANY_NODES', FLOW, { count: 1001, max: 1000 })],
  },
  {
    rule: '1 · más de MAX_FLOW_EDGES conexiones',
    definition: manyEdgesFlow(),
    expected: [error('FLOW_TOO_MANY_EDGES', FLOW, { count: 4095, max: 4000 })],
  },
  // 2. Cada nodo
  {
    rule: '2 · clave inválida',
    definition: flow([trigger(), plain('a', { key: 'Mal' })], [makeEdge('e1', 't', 'a')]),
    expected: [error('FLOW_NODE_KEY_INVALID', N('a'), { key: 'Mal' }, editKey('a'))],
  },
  {
    rule: '2 · clave repetida, en cada nodo que la usa',
    definition: flow(
      [
        trigger(),
        plain('a', { key: 'igual', position: { x: 0, y: 1 } }),
        plain('b', { key: 'igual', position: { x: 0, y: 2 } }),
      ],
      [makeEdge('e1', 't', 'a'), makeEdge('e2', 't', 'b')],
    ),
    expected: [
      error('FLOW_NODE_KEY_DUPLICATE', N('a'), { key: 'igual' }, editKey('a')),
      error('FLOW_NODE_KEY_DUPLICATE', N('b'), { key: 'igual' }, editKey('b')),
    ],
  },
  {
    rule: '2 · nodo sin nombre',
    definition: flow([trigger(), plain('a', { label: '   ' })], [makeEdge('e1', 't', 'a')]),
    expected: [warning('FLOW_NODE_LABEL_EMPTY', N('a'))],
  },
  {
    rule: '2 · tipo inexistente (y no sigue a parámetros)',
    definition: flow(
      [trigger(), plain('a', { type: 'core.nada', parameters: { cualquiera: 1 } })],
      [makeEdge('e1', 't', 'a')],
    ),
    expected: [error('FLOW_NODE_TYPE_UNKNOWN', N('a'), { type: 'core.nada' })],
  },
  {
    rule: '2 · versión inexistente',
    definition: flow([trigger(), plain('a', { typeVersion: 9 })], [makeEdge('e1', 't', 'a')]),
    expected: [error('FLOW_NODE_TYPE_VERSION_UNKNOWN', N('a'), { type: 'core.wait', version: 9 })],
  },
  {
    rule: '2 · hay una versión más nueva',
    definition: flow([trigger(), makeNode('a', legacyV1)], [makeEdge('e1', 't', 'a')]),
    expected: [warning('FLOW_NODE_TYPE_OUTDATED', N('a'), { type: 'test.legacy', version: 1, latest: 2 })],
  },
  {
    rule: '2 · parentId que no es un contenedor',
    definition: flow(
      [
        trigger(),
        makeNode('g', groupNode),
        plain('a', { parentId: nodeId('g') }),
        plain('b', { parentId: nodeId('a') }),
        plain('c', { parentId: nodeId('nada') }),
      ],
      [
        makeEdge('e1', 't', 'g'),
        makeEdge('e2', 't', 'a'),
        makeEdge('e3', 't', 'b'),
        makeEdge('e4', 't', 'c'),
      ],
    ),
    expected: [error('FLOW_NODE_PARENT_INVALID', N('b')), error('FLOW_NODE_PARENT_INVALID', N('c'))],
  },
  {
    rule: '2 · parámetros demasiado grandes',
    definition: flow(
      [
        trigger(),
        makeNode('a', setFields, { parameters: { fields: [{ name: 'x', value: 'a'.repeat(64_000) }] } }),
      ],
      [makeEdge('e1', 't', 'a')],
    ),
    expected: [error('FLOW_NODE_PARAMETERS_TOO_LARGE', N('a'), { size: 64_036, max: 64_000 })],
  },
  // 4. Conexiones
  {
    rule: '4 · conexión a un nodo que no existe',
    definition: flow([trigger()], [makeEdge('e1', 't', 'fantasma')]),
    expected: [error('FLOW_EDGE_UNKNOWN_NODE', E('e1'), { side: 'target' }, removeEdge('e1'))],
  },
  {
    rule: '4 · lazo',
    definition: flow([trigger(), plain('a')], [makeEdge('e1', 't', 'a'), makeEdge('e2', 'a', 'a')]),
    expected: [error('FLOW_EDGE_SELF_LOOP', E('e2'), {}, removeEdge('e2'))],
  },
  {
    rule: '4 · conexión hacia un disparador',
    definition: flow([trigger(), plain('a')], [makeEdge('e1', 't', 'a'), makeEdge('e2', 'a', 't')]),
    expected: [error('FLOW_EDGE_INTO_TRIGGER', E('e2'), {}, removeEdge('e2'))],
  },
  {
    rule: '4 · puerto inexistente (el nodo queda sin alcanzar)',
    definition: flow([trigger(), plain('a')], [makeEdge('e1', 't', 'a', 'main', 'otra')]),
    expected: [
      warning('FLOW_NODE_UNREACHABLE', N('a')),
      error('FLOW_EDGE_UNKNOWN_PORT', E('e1'), { side: 'target', port: 'otra' }, removeEdge('e1')),
    ],
  },
  {
    rule: '4 · conexión repetida',
    definition: flow([trigger(), plain('a')], [makeEdge('e1', 't', 'a'), makeEdge('e2', 't', 'a')]),
    expected: [warning('FLOW_EDGE_DUPLICATE', E('e2'), {}, removeEdge('e2'))],
  },
  // 5. Ciclos
  {
    rule: '5 · ciclo: cada conexión del componente',
    definition: flow(
      [trigger(), plain('a'), plain('b')],
      [makeEdge('e1', 't', 'a'), makeEdge('e2', 'a', 'b'), makeEdge('e3', 'b', 'a')],
    ),
    expected: [error('FLOW_CYCLE', E('e2'), { size: 2 }), error('FLOW_CYCLE', E('e3'), { size: 2 })],
  },
  // 6. Disparadores y alcance
  {
    rule: '6 · sin disparador activo',
    definition: flow(
      [makeNode('t', manualTrigger, { disabled: true }), plain('a')],
      [makeEdge('e1', 't', 'a')],
    ),
    expected: [error('FLOW_NO_TRIGGER', FLOW, { disabledTriggers: 1 }, { kind: 'addTrigger' })],
  },
  {
    rule: '6 · nodo que ningún disparador alcanza',
    definition: flow([trigger(), plain('a')]),
    expected: [warning('FLOW_NODE_UNREACHABLE', N('a'))],
  },
  // 7. Parámetros
  {
    rule: '7 · parámetro fuera de rango (y un nodo desactivado no se valida)',
    definition: flow(
      [
        trigger(),
        plain('a', { parameters: { amount: 0 } }),
        plain('b', { disabled: true, parameters: { amount: 0 } }),
      ],
      [makeEdge('e1', 't', 'a'), makeEdge('e2', 't', 'b')],
    ),
    expected: [error('FLOW_PARAMETER_TOO_SMALL', N('a', ['amount']), { min: 1 })],
  },
  {
    rule: '7 · texto fijo con llaves, con arreglo',
    definition: flow(
      [trigger(), makeNode('a', kitchenSink, { parameters: { text: 'a{{b' } })],
      [makeEdge('e1', 't', 'a')],
    ),
    expected: [
      warning(
        'FLOW_PARAMETER_LOOKS_LIKE_EXPRESSION',
        N('a', ['text']),
        {},
        {
          kind: 'convertToExpression',
          nodeId: nodeId('a'),
          parameterPath: ['text'],
        },
      ),
    ],
  },
  // 8. Expresiones
  {
    rule: '8 · error de sintaxis, con la posición del tramo',
    definition: flow([trigger(), usesTemplate('a', syntaxTemplate)], [makeEdge('e1', 't', 'a')]),
    expected: [
      // Falta el operando: el tramo vacío está donde termina la expresión (después de "+").
      error('FLOW_EXPRESSION_SYNTAX', N('a', ['text'], { start: 6, end: 6 }), {
        reason: 'unexpectedEnd',
        position: 6,
      }),
    ],
  },
  {
    rule: '8 · plantilla demasiado larga',
    definition: flow([trigger(), usesTemplate('a', 'a'.repeat(10_001))], [makeEdge('e1', 't', 'a')]),
    expected: [error('FLOW_EXPRESSION_LIMIT', N('a', ['text']), { limit: 'length', max: 10_000 })],
  },
  {
    rule: '8 · función inexistente (mapeo uno a uno)',
    definition: flow([trigger(), usesTemplate('a', '{{ foo(1) }}')], [makeEdge('e1', 't', 'a')]),
    expected: [
      error('FLOW_EXPRESSION_UNKNOWN_FUNCTION', N('a', ['text'], at('{{ foo(1) }}', 'foo')), { name: 'foo' }),
    ],
  },
  {
    rule: '8 · referencia dinámica',
    definition: flow(
      [trigger(), usesTemplate('a', '{{ nodes[vars.x].output }}')],
      [makeEdge('e1', 't', 'a')],
    ),
    expected: [
      error(
        'FLOW_EXPRESSION_DYNAMIC_REFERENCE',
        N('a', ['text'], at('{{ nodes[vars.x].output }}', 'nodes[vars.x]')),
      ),
    ],
  },
  {
    rule: '8 · clave inexistente, con sugerencia y arreglo',
    definition: flow([trigger(), usesTemplate('a', unknownNodeTemplate)], [makeEdge('e1', 't', 'a')]),
    expected: [
      error(
        'FLOW_EXPRESSION_UNKNOWN_NODE',
        N('a', ['text'], at(unknownNodeTemplate, 'tt')),
        { key: 'tt', suggestion: 't' },
        {
          kind: 'replaceReference',
          nodeId: nodeId('a'),
          parameterPath: ['text'],
          fromKey: 'tt',
          toKey: 't',
        },
      ),
    ],
  },
  {
    rule: '8 · clave repetida en la referencia',
    definition: flow(
      [
        trigger(),
        plain('b', { key: 'dup' }),
        plain('c', { key: 'dup' }),
        usesTemplate('a', '{{ nodes.dup.output }}'),
      ],
      [makeEdge('e1', 't', 'b'), makeEdge('e2', 't', 'c'), makeEdge('e3', 'b', 'a')],
    ),
    expected: [
      error('FLOW_EXPRESSION_AMBIGUOUS_NODE', N('a', ['text'], at('{{ nodes.dup.output }}', 'dup')), {
        key: 'dup',
      }),
      error('FLOW_NODE_KEY_DUPLICATE', N('b'), { key: 'dup' }, editKey('b')),
      error('FLOW_NODE_KEY_DUPLICATE', N('c'), { key: 'dup' }, editKey('c')),
    ],
  },
  {
    rule: '8 · el propio nodo',
    definition: flow([trigger(), usesTemplate('a', '{{ nodes.a.output }}')], [makeEdge('e1', 't', 'a')]),
    expected: [
      error('FLOW_EXPRESSION_SELF_REFERENCE', N('a', ['text'], at('{{ nodes.a.output }}', 'nodes.a.output'))),
    ],
  },
  {
    rule: '8 · no es ancestro',
    definition: flow(
      [trigger(), plain('b'), usesTemplate('a', '{{ nodes.b.output }}')],
      [makeEdge('e1', 't', 'a'), makeEdge('e2', 't', 'b')],
    ),
    expected: [
      error('FLOW_EXPRESSION_NOT_ANCESTOR', N('a', ['text'], at('{{ nodes.b.output }}', 'nodes.b.output')), {
        key: 'b',
      }),
    ],
  },
  {
    rule: '8 · ancestro desactivado',
    definition: flow(
      [trigger(), plain('b', { disabled: true }), usesTemplate('a', '{{ nodes.b.output }}')],
      [makeEdge('e1', 't', 'b'), makeEdge('e2', 'b', 'a')],
    ),
    expected: [
      warning(
        'FLOW_EXPRESSION_REFERENCES_DISABLED',
        N('a', ['text'], at('{{ nodes.b.output }}', 'nodes.b.output')),
        {
          key: 'b',
        },
      ),
    ],
  },
  {
    rule: '8 · ancestro que puede no haber corrido',
    definition: flow(
      [trigger(), plain('p'), plain('q'), usesTemplate('a', '{{ nodes.p.output }}')],
      [
        makeEdge('e1', 't', 'p'),
        makeEdge('e2', 't', 'q'),
        makeEdge('e3', 'p', 'a'),
        makeEdge('e4', 'q', 'a'),
      ],
    ),
    expected: [
      warning(
        'FLOW_EXPRESSION_MAYBE_MISSING',
        N('a', ['text'], at('{{ nodes.p.output }}', 'nodes.p.output')),
        { key: 'p' },
      ),
    ],
  },
  {
    rule: '8 · campo que la salida cerrada no tiene (las abiertas no avisan)',
    definition: flow(
      [
        trigger(),
        makeNode('c', condition, { parameters: { rules: [{ left: 1, operator: 'isEmpty' }] } }),
        makeNode('h', httpRequest, { parameters: { url: 'https://api.ejemplo.com' } }),
        usesTemplate(
          'a',
          '{{ nodes.c.output.resultado }} {{ nodes.h.output.headers.libre }} {{ nodes.h.output.body.x }}',
        ),
      ],
      [makeEdge('e1', 't', 'c'), makeEdge('e2', 'c', 'h', 'true'), makeEdge('e3', 'h', 'a')],
    ),
    expected: [
      warning(
        'FLOW_EXPRESSION_UNKNOWN_FIELD',
        N('a', ['text'], at('{{ nodes.c.output.resultado }}', 'nodes.c.output.resultado')),
        { key: 'c', field: 'resultado' },
      ),
    ],
  },
  {
    rule: '8 · variable no definida',
    definition: flow([trigger(), usesTemplate('a', varsTemplate)], [makeEdge('e1', 't', 'a')]),
    options: { variables: new Set(['token']) },
    expected: [
      warning('FLOW_EXPRESSION_UNKNOWN_VARIABLE', N('a', ['text'], at(varsTemplate, 'otra')), {
        name: 'otra',
      }),
    ],
  },
  // 9. Credenciales
  {
    rule: '9 · credencial pendiente en borrador',
    definition: flow(
      [
        trigger(),
        makeNode('m', sendEmail, { parameters: { to: 'ana@ejemplo.com', subject: 'Hola', body: 'Texto' } }),
      ],
      [makeEdge('e1', 't', 'm')],
    ),
    expected: [warning('FLOW_CREDENTIAL_PENDING', N('m'), { name: 'smtp' })],
  },
  {
    rule: '9 · credencial que falta o no existe, en publish',
    definition: flow(
      [
        trigger(),
        makeNode('m', sendEmail, { parameters: { to: 'ana@ejemplo.com', subject: 'Hola', body: 'Texto' } }),
        makeNode('n', sendEmail, {
          parameters: { to: 'ana@ejemplo.com', subject: 'Hola', body: 'Texto' },
          credentials: { smtp: 'vieja' },
        }),
        makeNode('o', sendEmail, {
          parameters: { to: 'ana@ejemplo.com', subject: 'Hola', body: 'Texto' },
          credentials: { smtp: 'buena' },
        }),
      ],
      [makeEdge('e1', 't', 'm'), makeEdge('e2', 't', 'n'), makeEdge('e3', 't', 'o')],
    ),
    options: { mode: 'publish', credentials: { exists: (id, type) => id === 'buena' && type === 'smtp' } },
    expected: [
      error('FLOW_CREDENTIAL_MISSING', N('m'), { name: 'smtp' }),
      error('FLOW_CREDENTIAL_MISSING', N('n'), { name: 'smtp' }),
    ],
  },
  // 10. Vínculos
  {
    rule: '10 · elemento con más de un vínculo',
    definition: flow([trigger()], [], {
      bindings: [makeBinding('el', ['t'], 'b1'), makeBinding('el', ['t'], 'b2')],
    }),
    expected: [error('FLOW_BINDING_ELEMENT_DUPLICATE', B('el'))],
  },
  {
    rule: '10 · nodo en más de un vínculo: se desvincula el posterior',
    definition: flow([trigger()], [], { bindings: [makeBinding('el_b', ['t']), makeBinding('el_a', ['t'])] }),
    expected: [error('FLOW_BINDING_NODE_DUPLICATE', B('el_b'), {}, unbind('el_b'))],
  },
  {
    rule: '10 · nodos del vínculo que ya no existen',
    definition: flow([trigger()], [], { bindings: [makeBinding('el', ['t', 'fantasma', 'otro'])] }),
    expected: [
      warning('FLOW_BINDING_NODES_MISSING', B('el'), { count: 2 }, { kind: 'pruneBinding', elementId: 'el' }),
    ],
  },
  {
    rule: '10 · con tablero: elemento ausente, marco o fuera del proceso',
    definition: flow(
      [trigger(), plain('a'), plain('b'), plain('c')],
      [makeEdge('e1', 't', 'a'), makeEdge('e2', 't', 'b'), makeEdge('e3', 't', 'c')],
      {
        bindings: [
          makeBinding('ausente', ['a']),
          makeBinding('marco', ['b']),
          makeBinding('afuera', ['c']),
          makeBinding('adentro', ['t']),
        ],
      },
    ),
    options: {
      board: {
        processId: processId('proceso'),
        elements: new Map([
          ['marco', { kind: 'frame', frameId: null }],
          ['afuera', { kind: 'sticky', frameId: 'otro_proceso' }],
          ['adentro', { kind: 'sticky', frameId: 'proceso' }],
        ]),
      },
    },
    expected: [
      warning('FLOW_BINDING_ELEMENT_OUTSIDE_PROCESS', B('afuera'), {}, unbind('afuera')),
      warning('FLOW_BINDING_ELEMENT_MISSING', B('ausente'), {}, unbind('ausente')),
      warning('FLOW_BINDING_ELEMENT_IS_FRAME', B('marco'), {}, unbind('marco')),
    ],
  },
];

const strip = (diagnostics: readonly FlowDiagnostic[]): Expected[] =>
  diagnostics.map(({ id: _id, ...rest }) => rest);

describe('validateFlow: un flujo por regla', () => {
  it('hay al menos 25 flujos', () => {
    expect(GOLDEN.length).toBeGreaterThanOrEqual(25);
  });

  it.each(GOLDEN)('$rule', ({ definition, options, expected }) => {
    const result = validateFlow(definition, { catalog: fixtureCatalogIndex, mode: 'draft', ...options });
    expect(strip(result.diagnostics)).toEqual(expected);
  });
});

describe('validateFlow: flujo combinado', () => {
  it('junta varias reglas, en el orden del resultado', () => {
    const definition = flow(
      [
        makeNode('t', manualTrigger, { label: 'Inicio', position: { x: 0, y: 0 } }),
        makeNode('datos', setFields, {
          label: '',
          position: { x: 0, y: 100 },
          parameters: {
            fields: [
              { name: 'cliente', value: expr('{{ nodes.t.output.nombre }}') },
              { name: 'cliente', value: 1 },
            ],
          },
        }),
        makeNode('mail', sendEmail, {
          position: { x: 0, y: 200 },
          parameters: {
            to: expr('{{ nodes.datos.output.mail }}'),
            subject: 'Hola {{ nombre }}',
            body: expr('{{ nodes.dato.output.cliente }}'),
          },
        }),
        makeNode('suelto', wait, { position: { x: 300, y: 0 } }),
      ],
      [makeEdge('e1', 't', 'datos'), makeEdge('e2', 'datos', 'mail'), makeEdge('e3', 'mail', 'fantasma')],
      { bindings: [makeBinding('paso', ['mail', 'borrado'])] },
    );
    const result = validateFlow(definition, {
      catalog: fixtureCatalogIndex,
      mode: 'draft',
      ignoredEntries: 1,
    });
    const bodySpan = at('{{ nodes.dato.output.cliente }}', 'dato');
    const toSpan = at('{{ nodes.datos.output.mail }}', 'nodes.datos.output.mail');
    expect(strip(result.diagnostics)).toEqual([
      warning('FLOW_DOCUMENT_ENTRIES_IGNORED', FLOW, { count: 1 }),
      warning('FLOW_NODE_UNREACHABLE', N('suelto')),
      warning('FLOW_NODE_LABEL_EMPTY', N('datos')),
      error('FLOW_PARAMETER_DUPLICATE_ITEM', N('datos', ['fields', 1, 'name']), { value: 'cliente' }),
      warning('FLOW_CREDENTIAL_PENDING', N('mail'), { name: 'smtp' }),
      error(
        'FLOW_EXPRESSION_UNKNOWN_NODE',
        N('mail', ['body'], bodySpan),
        { key: 'dato', suggestion: 'datos' },
        {
          kind: 'replaceReference',
          nodeId: nodeId('mail'),
          parameterPath: ['body'],
          fromKey: 'dato',
          toKey: 'datos',
        },
      ),
      warning(
        'FLOW_PARAMETER_LOOKS_LIKE_EXPRESSION',
        N('mail', ['subject']),
        {},
        {
          kind: 'convertToExpression',
          nodeId: nodeId('mail'),
          parameterPath: ['subject'],
        },
      ),
      warning('FLOW_EXPRESSION_UNKNOWN_FIELD', N('mail', ['to'], toSpan), { key: 'datos', field: 'mail' }),
      error('FLOW_EDGE_UNKNOWN_NODE', E('e3'), { side: 'target' }, removeEdge('e3')),
      warning(
        'FLOW_BINDING_NODES_MISSING',
        B('paso'),
        { count: 1 },
        { kind: 'pruneBinding', elementId: 'paso' },
      ),
    ]);
    expect(result.errorCount).toBe(3);
    expect(result.warningCount).toBe(7);
    expect(result.flowLevel).toHaveLength(1);
    expect(result.byNodeId.get(nodeId('mail'))).toHaveLength(4);
    expect(result.byEdgeId.get(edgeId('e3'))).toHaveLength(1);
    expect(result.byElementId.get('paso')).toHaveLength(1);
  });
});
