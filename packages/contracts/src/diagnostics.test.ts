import { describe, expect, it } from 'vitest';

import {
  EXPRESSION_SYNTAX_REASONS,
  FLOW_DIAGNOSTIC_CODES,
  diagnosticFixSchema,
  diagnosticTargetSchema,
  flowDiagnosticSchema,
  parameterPathSchema,
} from './diagnostics';

describe('FLOW_DIAGNOSTIC_CODES', () => {
  it('tiene los 65 códigos de la tabla, sin repetidos', () => {
    expect(FLOW_DIAGNOSTIC_CODES).toHaveLength(65);
    expect(new Set(FLOW_DIAGNOSTIC_CODES).size).toBe(FLOW_DIAGNOSTIC_CODES.length);
  });

  it('todos llevan el prefijo del módulo y están en UPPER_SNAKE', () => {
    for (const code of FLOW_DIAGNOSTIC_CODES) expect(code).toMatch(/^FLOW_[A-Z]+(?:_[A-Z]+)*$/);
  });
});

describe('EXPRESSION_SYNTAX_REASONS', () => {
  it('no tiene repetidos', () => {
    expect(new Set(EXPRESSION_SYNTAX_REASONS).size).toBe(EXPRESSION_SYNTAX_REASONS.length);
  });
});

describe('flowDiagnosticSchema', () => {
  const diagnostic = {
    id: 'node:n1:FLOW_PARAMETER_TOO_SHORT:subject',
    code: 'FLOW_PARAMETER_TOO_SHORT',
    severity: 'error',
    target: { kind: 'node', nodeId: 'n1', parameterPath: ['rules', 0, 'left'], span: { start: 3, end: 9 } },
    params: { min: 3, key: 'recibir_turno' },
    fix: { kind: 'convertToExpression', nodeId: 'n1', parameterPath: ['rules', 0, 'left'] },
  };

  it('acepta un diagnóstico de campo con tramo y arreglo', () => {
    expect(flowDiagnosticSchema.parse(diagnostic)).toEqual(diagnostic);
  });

  it('es serializable: sobrevive a JSON.stringify', () => {
    expect(flowDiagnosticSchema.parse(JSON.parse(JSON.stringify(diagnostic)))).toEqual(diagnostic);
  });

  it.each([
    ['un código desconocido', { code: 'FLOW_SOMETHING' }],
    ['un código sin prefijo', { code: 'NO_TRIGGER' }],
    ['una severidad desconocida', { severity: 'info' }],
    ['un parámetro que no es texto ni número', { params: { ok: true } }],
    ['un objetivo desconocido', { target: { kind: 'board' } }],
  ])('rechaza %s', (_label, patch) => {
    expect(flowDiagnosticSchema.safeParse({ ...diagnostic, ...patch }).success).toBe(false);
  });
});

describe('diagnosticTargetSchema', () => {
  it.each([
    [{ kind: 'flow' }],
    [{ kind: 'node', nodeId: 'n1' }],
    [{ kind: 'edge', edgeId: 'e1' }],
    [{ kind: 'binding', elementId: 'el-1' }],
  ])('acepta %j', (target) => {
    expect(diagnosticTargetSchema.safeParse(target).success).toBe(true);
  });

  it('rechaza un tramo con posiciones negativas', () => {
    const target = { kind: 'node', nodeId: 'n1', span: { start: -1, end: 2 } };
    expect(diagnosticTargetSchema.safeParse(target).success).toBe(false);
  });
});

describe('diagnosticFixSchema', () => {
  it.each([
    [{ kind: 'removeEdge', edgeId: 'e1' }],
    [{ kind: 'replaceReference', nodeId: 'n1', parameterPath: ['to'], fromKey: 'recibr', toKey: 'recibir' }],
    [{ kind: 'convertToExpression', nodeId: 'n1', parameterPath: ['subject'] }],
    [{ kind: 'unbindElement', elementId: 'el-1' }],
    [{ kind: 'pruneBinding', elementId: 'el-1' }],
    [{ kind: 'editKey', nodeId: 'n1' }],
    [{ kind: 'addTrigger' }],
  ])('acepta %j', (fix) => {
    expect(diagnosticFixSchema.safeParse(fix).success).toBe(true);
  });

  it('rechaza un arreglo sin sus datos', () => {
    expect(diagnosticFixSchema.safeParse({ kind: 'removeEdge' }).success).toBe(false);
  });
});

describe('parameterPathSchema', () => {
  it('acepta claves e índices', () => {
    expect(parameterPathSchema.safeParse(['cases', 2, 'equals']).success).toBe(true);
  });

  it.each([
    ['un índice negativo', ['cases', -1]],
    ['un índice con decimales', ['cases', 1.5]],
    ['más de 32 segmentos', Array.from({ length: 33 }, () => 'a')],
  ])('rechaza %s', (_label, path) => {
    expect(parameterPathSchema.safeParse(path).success).toBe(false);
  });
});
