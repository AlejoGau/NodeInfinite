import { defineNode, expr, field, z } from '@nodeinfinite/node-sdk';

import { COMPARISON_OPERATORS, UNARY_OPERATORS, compareValues } from '../shared/compare';

export const CONDITION_COMBINE_MODES = ['all', 'any'] as const;

const ruleSchema = z.object({
  left: field(expr(z.unknown()), { title: 'Valor' }),
  operator: field(z.enum(COMPARISON_OPERATORS), {
    title: 'Operador',
    enumLabels: {
      equals: 'Es igual a',
      notEquals: 'No es igual a',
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
    },
  }).default('equals'),
  right: field(expr(z.unknown()), {
    title: 'Comparar con',
    showWhen: { field: 'operator', notIn: [...UNARY_OPERATORS] },
    requiredWhenShown: true,
  }).optional(),
});

export const condition = defineNode({
  type: 'core.condition',
  version: 1,
  category: 'logic',
  display: {
    name: 'Condición',
    description: 'Revisa una o varias reglas y sigue por «Sí» o por «No».',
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
  parameters: z.object({
    combine: field(z.enum(CONDITION_COMBINE_MODES), {
      title: 'Cómo se combinan las reglas',
      enumLabels: { all: 'Se cumplen todas', any: 'Se cumple alguna' },
    }).default('all'),
    rules: field(z.array(ruleSchema).min(1).max(20), {
      title: 'Reglas',
      itemTitle: 'Regla',
      addLabel: 'Agregar regla',
    }),
  }),
  inputs: [{ name: 'main', label: 'Entrada' }],
  outputs: [
    { name: 'true', label: 'Sí' },
    { name: 'false', label: 'No' },
  ],
  output: z.object({ result: field(z.boolean(), { title: 'Resultado' }) }),
  sideEffects: 'none',
  async execute(ctx) {
    const { combine, rules } = ctx.parameters;
    const matches = (rule: (typeof rules)[number]) => compareValues(rule.left, rule.operator, rule.right);
    const result = combine === 'all' ? rules.every(matches) : rules.some(matches);
    return ctx.success({ result }, { ports: [result ? 'true' : 'false'] });
  },
});
