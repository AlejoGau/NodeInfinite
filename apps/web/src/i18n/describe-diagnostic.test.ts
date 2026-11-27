import {
  EXPRESSION_SYNTAX_REASONS,
  FLOW_DIAGNOSTIC_CODES,
  STRING_FORMATS,
  type FlowDiagnostic,
  type FlowDiagnosticCode,
} from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';

import { describeDiagnostic } from './describe-diagnostic';
import { argumentKindLabels, expressionSyntaxReasonLabels, parameterFormatMessages } from './es';

type Params = FlowDiagnostic['params'];

/** Parámetros de muestra por código, como los arma validateFlow (docs/12 §6.9). */
const sampleParams: Record<FlowDiagnosticCode, Params> = {
  FLOW_NO_TRIGGER: { disabledTriggers: 0 },
  FLOW_TOO_MANY_NODES: { count: 1001, max: 1000 },
  FLOW_TOO_MANY_EDGES: { count: 4001, max: 4000 },
  FLOW_DOCUMENT_ENTRIES_IGNORED: { count: 2 },
  FLOW_NODE_KEY_INVALID: { key: 'Recibir Turno' },
  FLOW_NODE_KEY_DUPLICATE: { key: 'recibir_turno' },
  FLOW_NODE_LABEL_EMPTY: {},
  FLOW_NODE_TYPE_UNKNOWN: { type: 'acme.crm' },
  FLOW_NODE_TYPE_VERSION_UNKNOWN: { type: 'core.sendEmail', version: 3 },
  FLOW_NODE_TYPE_OUTDATED: { type: 'core.sendEmail', version: 1, latest: 2 },
  FLOW_NODE_PARENT_INVALID: {},
  FLOW_NODE_UNREACHABLE: {},
  FLOW_NODE_PARAMETERS_TOO_LARGE: { size: 70_000, max: 64_000 },
  FLOW_EDGE_UNKNOWN_NODE: { side: 'target' },
  FLOW_EDGE_UNKNOWN_PORT: { side: 'source', port: 'case:0190f1c2' },
  FLOW_EDGE_SELF_LOOP: {},
  FLOW_EDGE_INTO_TRIGGER: {},
  FLOW_EDGE_DUPLICATE: {},
  FLOW_CYCLE: { size: 3 },
  FLOW_PARAMETER_REQUIRED: {},
  FLOW_PARAMETER_TYPE: { expected: 'number' },
  FLOW_PARAMETER_ENUM: {},
  FLOW_PARAMETER_TOO_SHORT: { min: 3 },
  FLOW_PARAMETER_TOO_LONG: { max: 300 },
  FLOW_PARAMETER_TOO_SMALL: { min: 1 },
  FLOW_PARAMETER_TOO_LARGE: { max: 28 },
  FLOW_PARAMETER_NOT_INTEGER: {},
  FLOW_PARAMETER_FORMAT: { format: 'email' },
  FLOW_PARAMETER_PATTERN: {},
  FLOW_PARAMETER_TOO_FEW_ITEMS: { min: 1 },
  FLOW_PARAMETER_TOO_MANY_ITEMS: { max: 20 },
  FLOW_PARAMETER_ITEM_ID: {},
  FLOW_PARAMETER_DUPLICATE_ITEM: { value: 'nombre' },
  FLOW_PARAMETER_UNKNOWN: { name: 'legacy' },
  FLOW_PARAMETER_EXPRESSION_NOT_ALLOWED: {},
  FLOW_PARAMETER_LOOKS_LIKE_EXPRESSION: {},
  FLOW_PARAMETER_EXPRESSION_ALWAYS_TEXT: { expected: 'integer' },
  FLOW_CREDENTIAL_PENDING: { name: 'smtp' },
  FLOW_CREDENTIAL_MISSING: { name: 'smtp' },
  FLOW_EXPRESSION_SYNTAX: { reason: 'unclosedInterpolation', position: 12 },
  FLOW_EXPRESSION_LIMIT: { limit: 'length', max: 10_000 },
  FLOW_EXPRESSION_UNSUPPORTED_OPERATOR: { operator: '&&', suggestion: 'and' },
  FLOW_EXPRESSION_UNKNOWN_FUNCTION: { name: 'toUpper' },
  FLOW_EXPRESSION_ARGUMENT_COUNT: { name: 'round', min: 1, max: 2, got: 3 },
  FLOW_EXPRESSION_ARGUMENT_TYPE: { name: 'upper', index: 1, expected: 'text' },
  FLOW_EXPRESSION_INVALID_TIMEZONE: { timezone: 'America/Atlantis' },
  FLOW_EXPRESSION_UNKNOWN_ROOT: { name: 'input' },
  FLOW_EXPRESSION_ROOT_NOT_AVAILABLE: { name: 'loop' },
  FLOW_EXPRESSION_UNKNOWN_CONTEXT_MEMBER: { root: 'execution', member: 'user' },
  FLOW_EXPRESSION_DYNAMIC_REFERENCE: {},
  FLOW_EXPRESSION_NODE_MEMBER_UNKNOWN: { member: 'data' },
  FLOW_EXPRESSION_UNKNOWN_NODE: { key: 'recibir_turn', suggestion: 'recibir_turno' },
  FLOW_EXPRESSION_AMBIGUOUS_NODE: { key: 'recibir_turno' },
  FLOW_EXPRESSION_SELF_REFERENCE: {},
  FLOW_EXPRESSION_NOT_ANCESTOR: { key: 'enviar_email' },
  FLOW_EXPRESSION_MAYBE_MISSING: { key: 'revisar_agenda' },
  FLOW_EXPRESSION_REFERENCES_DISABLED: { key: 'revisar_agenda' },
  FLOW_EXPRESSION_UNKNOWN_FIELD: { key: 'recibir_turno', field: 'telefono' },
  FLOW_EXPRESSION_UNKNOWN_VARIABLE: { name: 'empresa' },
  FLOW_BINDING_ELEMENT_DUPLICATE: {},
  FLOW_BINDING_NODE_DUPLICATE: {},
  FLOW_BINDING_NODES_MISSING: { count: 2 },
  FLOW_BINDING_ELEMENT_MISSING: {},
  FLOW_BINDING_ELEMENT_OUTSIDE_PROCESS: {},
  FLOW_BINDING_ELEMENT_IS_FRAME: {},
};

function diagnostic(code: FlowDiagnosticCode, params: Params = sampleParams[code]): FlowDiagnostic {
  return { id: `test:${code}`, code, severity: 'error', target: { kind: 'flow' }, params };
}

/** Un marcador `{palabra}` que quedó sin reemplazar. Las llaves dobles (`}}`) no cuentan. */
const PLACEHOLDER = /\{\w+\}/;

describe('describeDiagnostic', () => {
  it('cubre los 65 códigos', () => {
    expect(Object.keys(sampleParams)).toHaveLength(FLOW_DIAGNOSTIC_CODES.length);
    expect(FLOW_DIAGNOSTIC_CODES).toHaveLength(65);
  });

  it.each(FLOW_DIAGNOSTIC_CODES)('%s: con contexto no queda vacío ni con marcadores', (code) => {
    const text = describeDiagnostic(diagnostic(code), { field: 'Asunto', node: 'Enviar email' });
    expect(text.trim()).not.toBe('');
    expect(text).not.toMatch(PLACEHOLDER);
  });

  it.each(FLOW_DIAGNOSTIC_CODES)('%s: sin contexto tampoco', (code) => {
    const text = describeDiagnostic(diagnostic(code));
    expect(text.trim()).not.toBe('');
    expect(text).not.toMatch(PLACEHOLDER);
  });

  it('usa el título del campo que da el contexto', () => {
    expect(describeDiagnostic(diagnostic('FLOW_PARAMETER_REQUIRED'), { field: 'Asunto' })).toBe(
      '«Asunto» es obligatorio.',
    );
  });

  it('sin field en el contexto usa «Este campo»', () => {
    expect(describeDiagnostic(diagnostic('FLOW_PARAMETER_REQUIRED'))).toBe('«Este campo» es obligatorio.');
    expect(describeDiagnostic(diagnostic('FLOW_PARAMETER_REQUIRED'), { node: 'Enviar email' })).toBe(
      '«Este campo» es obligatorio.',
    );
  });

  it('los params ganan sobre el contexto', () => {
    const text = describeDiagnostic(diagnostic('FLOW_EXPRESSION_UNKNOWN_FIELD'), { field: 'Para' });
    expect(text).toBe('La salida de «recibir_turno» no tiene el campo «telefono».');
  });

  it.each(STRING_FORMATS)('FLOW_PARAMETER_FORMAT con format %s usa su texto', (format) => {
    const text = describeDiagnostic(diagnostic('FLOW_PARAMETER_FORMAT', { format }), { field: 'Para' });
    expect(text).toBe(parameterFormatMessages[format].replace('{field}', 'Para'));
  });

  it('FLOW_PARAMETER_FORMAT con un formato desconocido usa el texto genérico', () => {
    const text = describeDiagnostic(diagnostic('FLOW_PARAMETER_FORMAT', { format: 'ipv4' }), {
      field: 'Para',
    });
    expect(text).toBe('«Para» no tiene el formato esperado.');
  });

  it('FLOW_PARAMETER_TYPE y _ALWAYS_TEXT traducen lo que se espera', () => {
    expect(describeDiagnostic(diagnostic('FLOW_PARAMETER_TYPE'), { field: 'Cantidad' })).toBe(
      '«Cantidad» tiene que ser un número.',
    );
    expect(
      describeDiagnostic(diagnostic('FLOW_PARAMETER_EXPRESSION_ALWAYS_TEXT'), { field: 'Cantidad' }),
    ).toBe(
      'La expresión de «Cantidad» mezcla texto y datos, así que da texto; el campo espera un número entero.',
    );
  });

  it.each(Object.entries(argumentKindLabels))(
    'FLOW_EXPRESSION_ARGUMENT_TYPE traduce el tipo de argumento %s',
    (expected, label) => {
      const text = describeDiagnostic(
        diagnostic('FLOW_EXPRESSION_ARGUMENT_TYPE', { name: 'addDays', index: 1, expected }),
      );
      expect(text).toBe(`El dato 1 de «addDays» tiene que ser ${label}.`);
    },
  );

  it('FLOW_EXPRESSION_ARGUMENT_TYPE no usa los tipos de parámetro, ni al revés', () => {
    expect(
      describeDiagnostic(
        diagnostic('FLOW_EXPRESSION_ARGUMENT_TYPE', {
          name: 'formatDate',
          index: 2,
          expected: 'datePattern',
        }),
      ),
    ).toBe('El dato 2 de «formatDate» tiene que ser un formato de fecha válido.');
    expect(
      describeDiagnostic(diagnostic('FLOW_PARAMETER_TYPE', { expected: 'boolean' }), { field: 'Activo' }),
    ).toBe('«Activo» tiene que ser sí o no.');
  });

  it.each(EXPRESSION_SYNTAX_REASONS)('FLOW_EXPRESSION_SYNTAX traduce la razón %s', (reason) => {
    const text = describeDiagnostic(diagnostic('FLOW_EXPRESSION_SYNTAX', { reason, position: 0 }), {
      field: 'Asunto',
    });
    expect(text).toBe(`La expresión de «Asunto» tiene un error: ${expressionSyntaxReasonLabels[reason]}.`);
  });

  it('la razón unclosedInterpolation conserva sus llaves dobles', () => {
    const text = describeDiagnostic(diagnostic('FLOW_EXPRESSION_SYNTAX'), { field: 'Asunto' });
    expect(text).toBe('La expresión de «Asunto» tiene un error: falta cerrar con }}.');
  });

  it('FLOW_EXPRESSION_LIMIT arma el límite con su máximo', () => {
    const cases: readonly [string, number, string][] = [
      ['length', 10_000, 'más de 10000 caracteres'],
      ['depth', 32, 'más de 32 niveles anidados'],
      ['interpolations', 100, 'más de 100 expresiones'],
    ];
    for (const [limit, max, expected] of cases) {
      const text = describeDiagnostic(diagnostic('FLOW_EXPRESSION_LIMIT', { limit, max }), {
        field: 'Mensaje',
      });
      expect(text).toBe(`La expresión de «Mensaje» es demasiado grande: ${expected}.`);
    }
  });

  it('suma «¿Quisiste decir…?» cuando hay una sugerencia', () => {
    expect(describeDiagnostic(diagnostic('FLOW_EXPRESSION_UNKNOWN_NODE'))).toBe(
      'No hay ningún nodo con la clave «recibir_turn». ¿Quisiste decir «recibir_turno»?',
    );
    expect(describeDiagnostic(diagnostic('FLOW_EXPRESSION_UNKNOWN_NODE', { key: 'x' }))).toBe(
      'No hay ningún nodo con la clave «x».',
    );
    expect(describeDiagnostic(diagnostic('FLOW_EXPRESSION_UNKNOWN_NODE', { key: 'x', suggestion: '' }))).toBe(
      'No hay ningún nodo con la clave «x».',
    );
  });

  it('no repite la sugerencia si el mensaje ya la usa', () => {
    expect(describeDiagnostic(diagnostic('FLOW_EXPRESSION_UNSUPPORTED_OPERATOR'))).toBe(
      '«&&» no existe en las expresiones: usá «and».',
    );
  });

  it('un código de un Record que no conoce se muestra tal cual, sin dejar el marcador', () => {
    const text = describeDiagnostic(diagnostic('FLOW_EXPRESSION_SYNTAX', { reason: 'somethingNew' }), {
      field: 'Asunto',
    });
    expect(text).toBe('La expresión de «Asunto» tiene un error: somethingNew.');
  });

  it('un título de campo con llaves no se vuelve a interpretar', () => {
    const text = describeDiagnostic(diagnostic('FLOW_PARAMETER_TOO_SHORT'), { field: 'Nombre {min}' });
    expect(text).toBe('«Nombre {min}» tiene que tener al menos 3 caracteres.');
  });
});
