import type { JsonValue } from '@nodeinfinite/contracts';
import { defineNode, expr, field, z } from '@nodeinfinite/node-sdk';

import { asJsonValue } from '../shared/compare';

const FIELD_NAME_PATTERN = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

function isJsonObject(value: JsonValue | undefined): value is { [key: string]: JsonValue } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export const setFields = defineNode({
  type: 'core.setFields',
  version: 1,
  category: 'data',
  display: {
    name: 'Definir campos',
    description: 'Arma datos con nombre para usarlos en los pasos siguientes.',
    icon: 'braces',
    keywords: ['datos', 'campos', 'armar', 'preparar', 'guardar', 'variable', 'calcular', 'definir'],
    businessSummary: 'Prepara los datos del paso',
  },
  parameters: z.object({
    fields: field(
      z
        .array(
          z.object({
            name: field(z.string().regex(FIELD_NAME_PATTERN), { title: 'Nombre' }),
            value: field(expr(z.unknown()), { title: 'Valor' }),
          }),
        )
        .min(1)
        .max(50),
      { title: 'Campos', uniqueBy: 'name', itemTitle: 'Campo', addLabel: 'Agregar campo' },
    ),
    includeInput: field(z.boolean(), { title: 'Incluir los datos que llegan' }).default(false),
  }),
  inputs: [{ name: 'main', label: 'Entrada' }],
  outputs: [{ name: 'main' }],
  output: { fromParameter: 'fields', nameField: 'name' },
  sideEffects: 'none',
  async execute(ctx) {
    const { fields, includeInput } = ctx.parameters;
    const base = includeInput && isJsonObject(ctx.input) ? Object.entries(ctx.input) : [];
    // fromEntries crea propiedades propias: un campo "__proto__" no toca el prototipo.
    const output = Object.fromEntries([
      ...base,
      ...fields.map((item): [string, JsonValue] => [item.name, asJsonValue(item.value)]),
    ]);
    return ctx.success(output);
  },
});
