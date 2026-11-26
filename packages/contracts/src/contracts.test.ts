import { describe, expect, it } from 'vitest';

import { boardElementSchema, businessProfileSchema, processDraftSchema } from './index';

describe('boardElementSchema', () => {
  it('acepta una nota válida', () => {
    const result = boardElementSchema.safeParse({
      id: 'a',
      kind: 'sticky',
      color: 'yellow',
      text: 'Cliente pide turno',
      geometry: { x: 0, y: 0, width: 200, height: 120 },
    });
    expect(result.success).toBe(true);
  });

  it('rechaza geometría sin tamaño', () => {
    const result = boardElementSchema.safeParse({
      id: 'a',
      kind: 'text',
      text: 'Hola',
      geometry: { x: 0, y: 0, width: 0, height: 10 },
    });
    expect(result.success).toBe(false);
  });

  it('rechaza un tipo de elemento desconocido', () => {
    const result = boardElementSchema.safeParse({ id: 'a', kind: 'arrow', geometry: {} });
    expect(result.success).toBe(false);
  });
});

describe('businessProfileSchema', () => {
  it('exige nombre del negocio', () => {
    const result = businessProfileSchema.safeParse({
      schemaVersion: 1,
      businessName: '   ',
      tools: [],
      completedAt: new Date().toISOString(),
    });
    expect(result.success).toBe(false);
  });

  it('acepta un perfil con solo el nombre', () => {
    const result = businessProfileSchema.safeParse({
      schemaVersion: 1,
      businessName: 'Peluquería Marta',
      tools: [],
      completedAt: new Date().toISOString(),
    });
    expect(result.success).toBe(true);
  });
});

describe('processDraftSchema', () => {
  it('exige al menos dos pasos', () => {
    const result = processDraftSchema.safeParse({ name: 'Turnos', steps: [{ text: 'Uno', kind: 'step' }] });
    expect(result.success).toBe(false);
  });
});
