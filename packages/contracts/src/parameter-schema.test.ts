import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { objectParameterSchemaSchema, parameterSchemaSchema, parameterUiSchema } from './parameter-schema';

type ParameterMeta = { title?: string; 'x-expression'?: true; 'x-ui'?: Record<string, unknown> };

/** Lo mismo que hace buildCatalog (node-sdk): toJSONSchema con un registro propio y sin `$schema`. */
function toDialect(
  schema: z.ZodType,
  registry?: z.core.$ZodRegistry<ParameterMeta>,
  io: 'input' | 'output' = 'input',
) {
  const json: Record<string, unknown> = z.toJSONSchema(schema, {
    io,
    unrepresentable: 'throw',
    reused: 'inline',
    cycles: 'throw',
    target: 'draft-2020-12',
    ...(registry ? { metadata: registry } : {}),
  });
  const { $schema: _schema, ...rest } = json;
  return rest;
}

describe('el dialecto acepta las salidas reales de z.toJSONSchema', () => {
  it.each([
    ['email (con format y pattern)', z.email()],
    ['url', z.url()],
    ['fecha y hora ISO', z.iso.datetime()],
    ['texto con largo', z.string().min(1).max(60)],
    ['texto con pattern', z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)],
    ['entero (con los límites de entero seguro)', z.int().min(1)],
    ['número', z.number().min(0).max(100)],
    ['booleano con default', z.boolean().default(false)],
    ['enum con default', z.enum(['daily', 'weekly']).default('daily')],
    ['cualquier valor ({})', z.unknown()],
    [
      'lista de objetos',
      z
        .array(z.object({ id: z.string(), value: z.unknown() }))
        .min(1)
        .max(20),
    ],
  ])('%s', (_label, schema) => {
    const result = parameterSchemaSchema.safeParse(toDialect(schema));
    expect(result.success, JSON.stringify(result.error?.issues)).toBe(true);
  });

  it('un objeto con opcionales, defaults y metadatos del formulario', () => {
    const registry = z.registry<ParameterMeta>();
    const to = z.email().register(registry, { title: 'Para', 'x-expression': true });
    const operator = z
      .enum(['equals', 'isEmpty'])
      .default('equals')
      .register(registry, {
        title: 'Operador',
        'x-ui': { enumLabels: { equals: 'Es igual a', isEmpty: 'Está vacío' } },
      });
    const right = z.unknown().register(registry, {
      title: 'Comparar con',
      'x-expression': true,
      'x-ui': { showWhen: { field: 'operator', notIn: ['isEmpty'] }, requiredWhenShown: true },
    });
    const parameters = z.object({
      to,
      subject: z.string().min(1).max(300),
      rules: z.array(z.object({ operator, right: right.optional() })).min(1),
      note: z.string().optional(),
    });

    const dialect = toDialect(parameters, registry);
    const result = objectParameterSchemaSchema.safeParse(dialect);

    expect(result.success, JSON.stringify(result.error?.issues)).toBe(true);
    expect(dialect.required).toEqual(['to', 'subject', 'rules']);
    expect(result.data?.properties.to).toMatchObject({
      format: 'email',
      title: 'Para',
      'x-expression': true,
    });
  });

  it('un objeto vacío (un nodo sin parámetros)', () => {
    expect(objectParameterSchemaSchema.safeParse(toDialect(z.object({}))).success).toBe(true);
  });

  it('una salida con additionalProperties: false (io: output)', () => {
    const output = toDialect(z.object({ messageId: z.string() }), undefined, 'output');
    expect(output.additionalProperties).toBe(false);
    expect(parameterSchemaSchema.safeParse(output).success).toBe(true);
  });
});

describe('el dialecto rechaza lo que el formulario no sabe dibujar', () => {
  it('anyOf (una unión de literales)', () => {
    const union = toDialect(z.union([z.literal('a'), z.literal('b')]));
    expect(union.anyOf).toBeDefined();
    expect(parameterSchemaSchema.safeParse(union).success).toBe(false);
  });

  it.each([
    ['$ref', { $ref: '#/$defs/rule' }],
    ['const', { type: 'string', const: 'a' }],
    ['oneOf', { oneOf: [{ type: 'string' }, { type: 'number' }] }],
    ['un tipo con null', { type: ['string', 'null'] }],
    ['una palabra clave desconocida', { type: 'string', minProperties: 1 }],
    ['$schema sin quitar', { $schema: 'https://json-schema.org/draft/2020-12/schema', type: 'string' }],
    ['un formato desconocido', { type: 'string', format: 'ipv4' }],
    ['un enum vacío', { type: 'string', enum: [] }],
    ['una lista sin items', { type: 'array' }],
    ['un objeto sin properties', { type: 'object' }],
    ['una propiedad anidada fuera del dialecto', { type: 'object', properties: { a: { not: {} } } }],
    ['un x-ui con una pista desconocida', { type: 'string', 'x-ui': { color: 'red' } }],
  ])('%s', (_label, schema) => {
    expect(parameterSchemaSchema.safeParse(schema).success).toBe(false);
  });
});

describe('parameterUiSchema', () => {
  it('acepta todas las pistas', () => {
    const ui = {
      widget: 'hidden',
      placeholder: 'nombre@ejemplo.com',
      enumLabels: { a: 'A' },
      showWhen: { field: 'mode', in: ['duration'] },
      requiredWhenShown: true,
      autoId: true,
      uniqueBy: 'name',
      itemTitle: 'Caso',
      addLabel: 'Agregar caso',
      advanced: true,
    };
    expect(parameterUiSchema.parse(ui)).toEqual(ui);
  });

  it.each([
    ['un widget desconocido', { widget: 'slider' }],
    ['showWhen con in y notIn a la vez', { showWhen: { field: 'a', in: [1], notIn: [2] } }],
    ['showWhen sin valores', { showWhen: { field: 'a', in: [] } }],
    ['showWhen sin campo', { showWhen: { field: '', in: [1] } }],
  ])('rechaza %s', (_label, ui) => {
    expect(parameterUiSchema.safeParse(ui).success).toBe(false);
  });
});
