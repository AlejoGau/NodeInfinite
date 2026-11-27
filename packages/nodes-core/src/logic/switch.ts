import { defineNode, expr, field, z } from '@nodeinfinite/node-sdk';

import { asJsonValue, jsonEquals } from '../shared/compare';

export const SWITCH_CASE_PREFIX = 'case:';
export const SWITCH_FALLBACK_PORT = 'fallback';

const caseSchema = z.object({
  id: field(z.string().min(1).max(64), { title: 'Identificador', widget: 'hidden', autoId: true }),
  label: field(z.string().max(60), { title: 'Nombre de la salida' }).default(''),
  equals: field(expr(z.unknown()), { title: 'Es igual a' }),
});

export const switchNode = defineNode({
  type: 'core.switch',
  version: 1,
  category: 'logic',
  display: {
    name: 'Switch',
    description: 'Compara un valor con varios casos y sigue por el primero que coincide.',
    icon: 'split',
    keywords: ['según', 'casos', 'opciones', 'tipo', 'elegir', 'clasificar', 'derivar'],
    businessSummary: 'Elige un camino según {{ parameters.value }}',
  },
  parameters: z.object({
    value: field(expr(z.unknown()), { title: 'Valor a comparar' }),
    cases: field(z.array(caseSchema).min(1).max(20), {
      title: 'Casos',
      itemTitle: 'Caso',
      addLabel: 'Agregar caso',
    }),
  }),
  inputs: [{ name: 'main', label: 'Entrada' }],
  outputs: {
    fromParameter: 'cases',
    nameField: 'id',
    labelField: 'label',
    fallbackLabel: 'Caso {n}',
    prefix: SWITCH_CASE_PREFIX,
    after: [{ name: SWITCH_FALLBACK_PORT, label: 'Ninguno coincide' }],
  },
  output: z.object({
    value: field(z.unknown(), { title: 'Valor' }),
    matchedCase: field(z.string().nullable(), {
      title: 'Caso que coincidió',
      description: 'El identificador del caso, o vacío si ninguno coincidió.',
    }),
  }),
  sideEffects: 'none',
  async execute(ctx) {
    const value = asJsonValue(ctx.parameters.value);
    const matched = ctx.parameters.cases.find((item) => jsonEquals(value, item.equals));
    if (!matched) return ctx.success({ value, matchedCase: null }, { ports: [SWITCH_FALLBACK_PORT] });
    return ctx.success({ value, matchedCase: matched.id }, { ports: [SWITCH_CASE_PREFIX + matched.id] });
  },
});
