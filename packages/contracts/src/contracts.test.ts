import { describe, expect, it } from 'vitest';

import {
  MAX_AUTOMATION_NOTE_LENGTH,
  automationRequestSchema,
  boardElementSchema,
  businessProfileSchema,
  processDraftSchema,
} from './index';

const sticky = {
  id: 'a',
  kind: 'sticky',
  color: 'yellow',
  text: 'Le confirmo el horario',
  frameId: 'frame-1',
  geometry: { x: 0, y: 0, width: 200, height: 120 },
};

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

describe('automationRequest', () => {
  const requestedAt = '2026-11-26T12:00:00.000Z';

  it('una nota con un pedido de automatización lo conserva', () => {
    const element = { ...sticky, automationRequest: { note: 'Que se mande solo', requestedAt } };
    expect(boardElementSchema.parse(element)).toEqual(element);
  });

  it('el pedido es opcional y la nota también', () => {
    expect(boardElementSchema.safeParse(sticky).success).toBe(true);
    expect(boardElementSchema.safeParse({ ...sticky, automationRequest: { requestedAt } }).success).toBe(
      true,
    );
  });

  it('las formas y los textos también lo aceptan', () => {
    const shape = { ...sticky, kind: 'shape', variant: 'diamond', automationRequest: { requestedAt } };
    const { color: _color, ...withoutColor } = shape;
    expect(boardElementSchema.safeParse(withoutColor).success).toBe(true);
  });

  it('un marco no lleva pedido: el campo se descarta', () => {
    const frame = {
      id: 'f',
      kind: 'frame',
      title: 'Turnos',
      geometry: { x: 0, y: 0, width: 600, height: 400 },
      automationRequest: { requestedAt },
    };
    expect(boardElementSchema.parse(frame)).not.toHaveProperty('automationRequest');
  });

  it.each([
    ['una nota demasiado larga', { note: 'a'.repeat(MAX_AUTOMATION_NOTE_LENGTH + 1), requestedAt }],
    ['una fecha que no es ISO', { requestedAt: '26/11/2026' }],
    ['sin fecha', { note: 'Hola' }],
  ])('rechaza %s', (_label, request) => {
    expect(automationRequestSchema.safeParse(request).success).toBe(false);
    expect(boardElementSchema.safeParse({ ...sticky, automationRequest: request }).success).toBe(false);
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
