import { FLOW_DIAGNOSTIC_CODES, type JsonValue } from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';

import {
  defaultParameters,
  isFieldRequired,
  isFieldVisible,
  listExpressionSites,
  parameterLabelAt,
  schemaAtPath,
  validateParameters,
  type ParameterIssue,
} from './parameters';
import { condition, httpRequest, kitchenSink, sendEmail, setFields, switchNode, wait } from './test-fixtures';

const expr = (template: string) => ({ $expr: template });
const sink = (parameters: Record<string, JsonValue>) =>
  validateParameters(kitchenSink.parameters, { text: 'ok', ...parameters });

type Case = {
  readonly title: string;
  readonly parameters: Record<string, JsonValue>;
  readonly expected: Partial<ParameterIssue>;
};

const CASES: readonly Case[] = [
  {
    title: 'REQUIRED vacío',
    parameters: { text: '' },
    expected: { code: 'FLOW_PARAMETER_REQUIRED', path: ['text'] },
  },
  {
    title: 'TYPE',
    parameters: { flag: 'sí' },
    expected: { code: 'FLOW_PARAMETER_TYPE', path: ['flag'], params: { expected: 'boolean' } },
  },
  { title: 'ENUM', parameters: { choice: 'c' }, expected: { code: 'FLOW_PARAMETER_ENUM', path: ['choice'] } },
  {
    title: 'TOO_SHORT',
    parameters: { text: 'a' },
    expected: { code: 'FLOW_PARAMETER_TOO_SHORT', params: { min: 2 } },
  },
  {
    title: 'TOO_LONG',
    parameters: { text: 'abcdef' },
    expected: { code: 'FLOW_PARAMETER_TOO_LONG', params: { max: 5 } },
  },
  {
    title: 'TOO_SMALL',
    parameters: { count: 0 },
    expected: { code: 'FLOW_PARAMETER_TOO_SMALL', params: { min: 1 } },
  },
  {
    title: 'TOO_SMALL exclusivo',
    parameters: { ratio: 0 },
    expected: { code: 'FLOW_PARAMETER_TOO_SMALL', params: { min: 0 } },
  },
  {
    title: 'TOO_LARGE',
    parameters: { count: 11 },
    expected: { code: 'FLOW_PARAMETER_TOO_LARGE', params: { max: 10 } },
  },
  {
    title: 'TOO_LARGE exclusivo',
    parameters: { ratio: 1 },
    expected: { code: 'FLOW_PARAMETER_TOO_LARGE', params: { max: 1 } },
  },
  {
    title: 'NOT_INTEGER',
    parameters: { count: 2.5 },
    expected: { code: 'FLOW_PARAMETER_NOT_INTEGER', path: ['count'] },
  },
  {
    title: 'FORMAT date',
    parameters: { day: '2026-02-30' },
    expected: { code: 'FLOW_PARAMETER_FORMAT', params: { format: 'date' } },
  },
  {
    title: 'FORMAT time',
    parameters: { hour: '25:00' },
    expected: { code: 'FLOW_PARAMETER_FORMAT', params: { format: 'time' } },
  },
  {
    title: 'FORMAT uri',
    parameters: { website: 'ftp://x.com' },
    expected: { code: 'FLOW_PARAMETER_FORMAT', params: { format: 'uri' } },
  },
  {
    title: 'FORMAT date-time sin zona',
    parameters: { moment: '2026-11-27T10:00:00' },
    expected: { code: 'FLOW_PARAMETER_FORMAT', params: { format: 'date-time' } },
  },
  {
    title: 'FORMAT email',
    parameters: { mail: 'sin-arroba' },
    expected: { code: 'FLOW_PARAMETER_FORMAT', params: { format: 'email' } },
  },
  {
    title: 'PATTERN',
    parameters: { code: 'abc' },
    expected: { code: 'FLOW_PARAMETER_PATTERN', path: ['code'] },
  },
  {
    title: 'TOO_FEW_ITEMS',
    parameters: { tags: [] },
    expected: { code: 'FLOW_PARAMETER_TOO_FEW_ITEMS', params: { min: 1 } },
  },
  {
    title: 'TOO_MANY_ITEMS',
    parameters: { tags: ['a', 'b', 'c'] },
    expected: { code: 'FLOW_PARAMETER_TOO_MANY_ITEMS', params: { max: 2 } },
  },
  {
    title: 'UNKNOWN',
    parameters: { sobra: 1 },
    expected: { code: 'FLOW_PARAMETER_UNKNOWN', path: ['sobra'], params: { name: 'sobra' } },
  },
  {
    title: 'UNKNOWN anidado en objeto cerrado',
    parameters: { settings: { retries: 1, otra: true } },
    expected: { code: 'FLOW_PARAMETER_UNKNOWN', path: ['settings', 'otra'] },
  },
  {
    title: 'EXPRESSION_NOT_ALLOWED',
    parameters: { fixedOnly: expr('{{ 1 }}') },
    expected: { code: 'FLOW_PARAMETER_EXPRESSION_NOT_ALLOWED', path: ['fixedOnly'] },
  },
  {
    title: 'LOOKS_LIKE_EXPRESSION con arreglo',
    parameters: { text: 'a{{b' },
    expected: { code: 'FLOW_PARAMETER_LOOKS_LIKE_EXPRESSION', fix: 'convertToExpression' },
  },
  {
    title: 'EXPRESSION_ALWAYS_TEXT',
    parameters: { count: expr('total: {{ nodes.a.output.n }}') },
    expected: { code: 'FLOW_PARAMETER_EXPRESSION_ALWAYS_TEXT', params: { expected: 'integer' } },
  },
];

describe('validateParameters: un caso por código', () => {
  it.each(CASES)('$title', ({ parameters, expected }) => {
    const { issues } = sink(parameters);
    expect(issues).toEqual([expect.objectContaining(expected)]);
  });

  it('ITEM_ID: autoId vacío o repetido', () => {
    const { issues } = validateParameters(switchNode.parameters, {
      value: expr('{{ 1 }}'),
      cases: [{ id: 'a', equals: 1 }, { id: '', equals: 2 }, { id: 'a', equals: 3 }, { equals: 4 }],
    });
    expect(issues.map((issue) => [issue.code, issue.path])).toEqual([
      ['FLOW_PARAMETER_ITEM_ID', ['cases', 1, 'id']],
      ['FLOW_PARAMETER_ITEM_ID', ['cases', 2, 'id']],
      ['FLOW_PARAMETER_ITEM_ID', ['cases', 3, 'id']],
    ]);
  });

  it('DUPLICATE_ITEM: uniqueBy sin espacios en los bordes, en el ítem posterior', () => {
    const { issues } = validateParameters(setFields.parameters, {
      fields: [
        { name: 'cliente', value: 1 },
        { name: ' cliente ', value: 2 },
      ],
    });
    expect(issues).toContainEqual({
      code: 'FLOW_PARAMETER_DUPLICATE_ITEM',
      path: ['fields', 1, 'name'],
      params: { value: 'cliente' },
    });
  });

  it('cubre todos los códigos FLOW_PARAMETER_*', () => {
    const covered = new Set([
      ...CASES.map((entry) => entry.expected.code),
      'FLOW_PARAMETER_ITEM_ID',
      'FLOW_PARAMETER_DUPLICATE_ITEM',
    ]);
    const all = FLOW_DIAGNOSTIC_CODES.filter((code) => code.startsWith('FLOW_PARAMETER_'));
    expect([...covered].sort()).toEqual([...all].sort());
  });
});

describe('validateParameters: reglas', () => {
  it("ausente, '' y { $expr: '' } en un requerido dan REQUIRED, nunca TOO_SHORT", () => {
    expect(validateParameters(kitchenSink.parameters, {}).issues).toEqual([
      { code: 'FLOW_PARAMETER_REQUIRED', path: ['text'], params: {} },
    ]);
    expect(sink({ text: '' }).issues).toEqual([
      { code: 'FLOW_PARAMETER_REQUIRED', path: ['text'], params: {} },
    ]);
    expect(sink({ text: expr('') }).issues).toEqual([
      { code: 'FLOW_PARAMETER_REQUIRED', path: ['text'], params: {} },
    ]);
  });

  it('un default cumple el requerido', () => {
    const schema = { ...kitchenSink.parameters, required: ['text', 'mode'] };
    schema.properties = { ...schema.properties, mode: { type: 'string', default: 'x' } };
    expect(validateParameters(schema, { text: 'ok' }).issues).toEqual([]);
  });

  it('format gana a pattern', () => {
    expect(sink({ mail: 'ana@ejemplo.com' }).issues).toEqual([]);
  });

  it('una expresión en un campo con x-expression se registra y no se valida el tipo', () => {
    const result = sink({ count: expr('{{ nodes.a.output.n }}'), flag: expr('{{ true }}') });
    expect(result.issues).toEqual([]);
    expect(result.expressions.map((site) => site.path)).toEqual([['count'], ['flag']]);
    expect(result.expressions[0]?.template).toBe('{{ nodes.a.output.n }}');
  });

  it('LOOKS_LIKE_EXPRESSION sin arreglo si el campo no acepta expresiones', () => {
    expect(sink({ fixedOnly: 'Hola {{ nombre }}' }).issues).toEqual([
      { code: 'FLOW_PARAMETER_LOOKS_LIKE_EXPRESSION', path: ['fixedOnly'], params: {} },
    ]);
  });

  it('un campo oculto por showWhen no se valida', () => {
    expect(
      validateParameters(wait.parameters, { mode: 'duration', amount: 2, until: 'cualquier cosa' }).issues,
    ).toEqual([]);
  });

  it('requiredWhenShown: obligatorio solo si se ve; el default del hermano decide la visibilidad', () => {
    expect(validateParameters(wait.parameters, { mode: 'until' }).issues).toEqual([
      { code: 'FLOW_PARAMETER_REQUIRED', path: ['until'], params: {} },
    ]);
    expect(validateParameters(wait.parameters, {}).issues).toEqual([]);
  });

  it('showWhen con el hermano en modo expresión: el campo cuenta como visible', () => {
    // `mode` no acepta expresiones (eso se informa aparte), pero igual decide: amount y until se validan los dos.
    const { issues } = validateParameters(wait.parameters, { mode: expr('{{ vars.modo }}'), amount: 'x' });
    expect(issues.map((issue) => [issue.code, issue.path])).toEqual([
      ['FLOW_PARAMETER_EXPRESSION_NOT_ALLOWED', ['mode']],
      ['FLOW_PARAMETER_TYPE', ['amount']],
      ['FLOW_PARAMETER_REQUIRED', ['until']],
    ]);
  });

  it('showWhen notIn dentro de los ítems de una lista', () => {
    const { issues } = validateParameters(condition.parameters, {
      rules: [{ left: 1, operator: 'isEmpty' }, { left: 1, operator: 'equals' }, { left: 1 }],
    });
    expect(issues.map((issue) => issue.path)).toEqual([
      ['rules', 1, 'right'],
      ['rules', 2, 'right'],
    ]);
  });

  it('objetos con claves libres: properties {} + additionalProperties', () => {
    expect(
      validateParameters(httpRequest.parameters, {
        url: 'https://api.com',
        headers: { 'X-Id': 'a', Auth: expr('{{ vars.token }}') },
      }).issues,
    ).toEqual([]);
    const { issues, expressions } = validateParameters(httpRequest.parameters, {
      url: 'https://api.com',
      headers: { 'X-Id': 3 },
    });
    expect(issues).toEqual([
      { code: 'FLOW_PARAMETER_TYPE', path: ['headers', 'X-Id'], params: { expected: 'text' } },
    ]);
    expect(expressions).toEqual([]);
    expect(sink({ labels: { libre: 'x', otra: 'y' } }).issues).toEqual([]);
  });

  it('un schema sin type acepta cualquier valor, también null', () => {
    expect(sink({ extra: null }).issues).toEqual([]);
    expect(sink({ extra: { a: [1, 'b'] } }).issues).toEqual([]);
    expect(validateParameters(httpRequest.parameters, { url: 'https://a.com', body: null }).issues).toEqual(
      [],
    );
  });

  it('el tipo equivocado de una lista o un objeto', () => {
    expect(sink({ tags: 'a' }).issues).toEqual([
      { code: 'FLOW_PARAMETER_TYPE', path: ['tags'], params: { expected: 'list' } },
    ]);
    expect(sink({ settings: [] }).issues).toEqual([
      { code: 'FLOW_PARAMETER_TYPE', path: ['settings'], params: { expected: 'object' } },
    ]);
    expect(sink({ count: '3' }).issues).toEqual([
      { code: 'FLOW_PARAMETER_TYPE', path: ['count'], params: { expected: 'integer' } },
    ]);
  });

  it('una sola interpolación en un campo numérico conserva el tipo: sin ALWAYS_TEXT', () => {
    expect(sink({ count: expr('  {{ nodes.a.output.n }} ') }).issues).toEqual([]);
  });
});

describe('isFieldVisible e isFieldRequired', () => {
  it('in y notIn', () => {
    const amount = wait.parameters.properties.amount!;
    expect(isFieldVisible(amount, { mode: 'duration' })).toBe(true);
    expect(isFieldVisible(amount, { mode: 'until' })).toBe(false);
    expect(isFieldVisible(amount, { mode: expr('x') })).toBe(true);
    expect(isFieldRequired(wait.parameters, 'until', { mode: 'until' })).toBe(true);
    expect(isFieldRequired(wait.parameters, 'until', { mode: 'duration' })).toBe(false);
    expect(isFieldRequired(sendEmail.parameters, 'to', {})).toBe(true);
    expect(isFieldRequired(sendEmail.parameters, 'nada', {})).toBe(false);
  });
});

describe('defaultParameters', () => {
  it('toma los defaults y arma minItems ítems con autoId generados', () => {
    let next = 0;
    const generateId = () => `id${++next}`;
    expect(defaultParameters(switchNode.parameters, generateId)).toEqual({
      cases: [{ id: 'id1', label: '' }],
    });
    expect(defaultParameters(wait.parameters, generateId)).toEqual({
      mode: 'duration',
      amount: 1,
      unit: 'hours',
    });
    expect(defaultParameters(condition.parameters, generateId)).toEqual({
      combine: 'all',
      rules: [{ operator: 'equals' }],
    });
  });

  it('una lista con default lo copia y regenera los autoId', () => {
    const schema = {
      ...switchNode.parameters,
      properties: {
        ...switchNode.parameters.properties,
        cases: { ...switchNode.parameters.properties.cases!, default: [{ id: 'viejo', label: 'A' }] },
      },
    };
    const defaults = defaultParameters(schema as typeof switchNode.parameters, () => 'nuevo');
    expect(defaults).toEqual({ cases: [{ id: 'nuevo', label: 'A' }] });
  });
});

describe('caminos y etiquetas', () => {
  it('listExpressionSites encuentra las expresiones anidadas', () => {
    expect(
      listExpressionSites({ a: expr('x'), b: [{ c: expr('y') }, 1], d: { e: { f: expr('z') } } }),
    ).toEqual([
      { path: ['a'], template: 'x' },
      { path: ['b', 0, 'c'], template: 'y' },
      { path: ['d', 'e', 'f'], template: 'z' },
    ]);
  });

  it('schemaAtPath baja por propiedades, ítems y additionalProperties', () => {
    expect(schemaAtPath(switchNode.parameters, ['cases', 0, 'equals'])?.title).toBe('Es igual a');
    expect(schemaAtPath(httpRequest.parameters, ['headers', 'X-Id'])?.type).toBe('string');
    expect(schemaAtPath(switchNode.parameters, ['cases', 'x'])).toBeUndefined();
    expect(schemaAtPath(switchNode.parameters, [])).toBe(switchNode.parameters);
  });

  it('parameterLabelAt: título, clave humanizada o "<itemTitle> <n>"', () => {
    expect(parameterLabelAt(sendEmail.parameters, ['to'])).toBe('Para');
    expect(parameterLabelAt(kitchenSink.parameters, ['fecha_turno'])).toBe('Fecha turno');
    expect(parameterLabelAt(kitchenSink.parameters, ['fixedOnly'])).toBe('Solo fijo');
    expect(parameterLabelAt(switchNode.parameters, ['cases', 1])).toBe('Caso 2');
    expect(parameterLabelAt(switchNode.parameters, ['cases', 1, 'equals'])).toBe('Es igual a');
    expect(parameterLabelAt(kitchenSink.parameters, ['tags', 0])).toBe('Tags 1');
    expect(parameterLabelAt(setFields.parameters, ['includeInput'])).toBe('Incluir los datos que llegan');
    expect(parameterLabelAt(kitchenSink.parameters, ['noExiste'])).toBe('No existe');
  });
});
