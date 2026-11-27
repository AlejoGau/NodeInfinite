import { defineNode, field, z } from '@nodeinfinite/node-sdk';

export const MERGE_MODES = ['waitAll', 'first'] as const;

export const merge = defineNode({
  type: 'core.merge',
  version: 1,
  category: 'logic',
  display: {
    name: 'Unir',
    description: 'Junta varias ramas del proceso en una: espera a todas o sigue con la primera que llega.',
    icon: 'merge',
    keywords: ['unir', 'juntar', 'combinar', 'cuando terminen', 'ambos'],
    businessSummary: 'Junta las ramas del proceso',
  },
  parameters: z.object({
    mode: field(z.enum(MERGE_MODES), {
      title: 'Cuándo sigue',
      enumLabels: { waitAll: 'Esperar a todas las ramas', first: 'Seguir con la primera que llegue' },
    }).default('waitAll'),
  }),
  inputs: [{ name: 'main', label: 'Entrada' }],
  outputs: [{ name: 'main' }],
  output: z.object({
    branches: field(z.record(z.string(), z.unknown()), {
      title: 'Ramas',
      description: 'La salida de cada rama, por la clave del paso de origen.',
    }),
  }),
  sideEffects: 'none',
  readiness(parameters) {
    return parameters.mode === 'first' ? 'firstDelivered' : 'allSettled';
  },
  async execute(ctx) {
    // fromEntries crea propiedades propias: una clave "__proto__" no toca el prototipo.
    const branches = Object.fromEntries(
      ctx.inputs.map((incoming) => [incoming.fromNodeKey, incoming.output]),
    );
    return ctx.success({ branches });
  },
});
