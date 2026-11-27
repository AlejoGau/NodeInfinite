import { describe, expect, it } from 'vitest';

import { expr, field, fieldMeta, parameterMetadata, z } from './parameters';

const toJson = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { metadata: parameterMetadata, io: 'input', target: 'draft-2020-12' });

describe('expr y field', () => {
  it('emiten x-expression, title, description, x-ui y default en el JSON Schema', () => {
    const schema = z.object({
      to: field(expr(z.email()), {
        title: 'Para',
        description: 'Una dirección',
        placeholder: 'a@b.com',
      }).optional(),
      mode: field(z.enum(['a', 'b']), {
        title: 'Modo',
        enumLabels: { a: 'A', b: 'B' },
        advanced: true,
      }).default('a'),
    });
    const json = toJson(schema);
    expect(json.properties?.['to']).toMatchObject({
      type: 'string',
      format: 'email',
      title: 'Para',
      description: 'Una dirección',
      'x-expression': true,
      'x-ui': { placeholder: 'a@b.com' },
    });
    expect(json.properties?.['mode']).toMatchObject({
      default: 'a',
      enum: ['a', 'b'],
      title: 'Modo',
      'x-ui': { enumLabels: { a: 'A', b: 'B' }, advanced: true },
    });
    expect(json.required).toBeUndefined();
  });

  it('field combina con lo que ya estaba en el registro, también x-ui', () => {
    const schema = field(field(expr(z.string()), { title: 'Uno', widget: 'textarea' }), {
      title: 'Dos',
      placeholder: 'algo',
    });
    expect(parameterMetadata.get(schema)).toEqual({
      'x-expression': true,
      title: 'Dos',
      'x-ui': { widget: 'textarea', placeholder: 'algo' },
    });
  });

  it('no escribe en el globalRegistry de Zod', () => {
    const schema = field(z.string(), { title: 'Privado' });
    expect(z.globalRegistry.get(schema)).toBeUndefined();
    expect(z.toJSONSchema(schema)).not.toHaveProperty('title');
  });

  it('field sin pistas de formulario no agrega x-ui', () => {
    expect(parameterMetadata.get(field(z.string(), { title: 'Solo título' }))).toEqual({
      title: 'Solo título',
    });
  });

  it('fieldMeta junta los metadatos a través de optional y default', () => {
    const schema = field(expr(z.int()), { title: 'Cantidad', requiredWhenShown: true }).default(1).optional();
    expect(fieldMeta(schema)).toEqual({
      'x-expression': true,
      title: 'Cantidad',
      'x-ui': { requiredWhenShown: true },
    });
  });
});
