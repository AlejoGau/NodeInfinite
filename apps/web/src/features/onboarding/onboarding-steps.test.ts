import { describe, expect, it } from 'vitest';

import { EMPTY_ANSWERS, clearStep, toBusinessProfile, validateStep } from './onboarding-steps';

const NOW = new Date('2026-11-26T12:00:00.000Z');

describe('validateStep', () => {
  it('exige el nombre del negocio', () => {
    expect(validateStep('name', { ...EMPTY_ANSWERS, businessName: '   ' })).toBe('name-required');
    expect(validateStep('name', { ...EMPTY_ANSWERS, businessName: 'Peluquería Marta' })).toBe('ok');
  });

  it('deja pasar las preguntas opcionales sin responder', () => {
    expect(validateStep('industry', EMPTY_ANSWERS)).toBe('ok');
    expect(validateStep('tools', EMPTY_ANSWERS)).toBe('ok');
  });
});

describe('clearStep', () => {
  it('omitir el rubro borra también el texto de "Otro"', () => {
    const answers = { ...EMPTY_ANSWERS, industry: 'other' as const, industryOther: 'Veterinaria' };
    expect(clearStep('industry', answers)).toMatchObject({ industry: null, industryOther: '' });
  });
});

describe('toBusinessProfile', () => {
  it('arma un perfil con solo el nombre', () => {
    const profile = toBusinessProfile({ ...EMPTY_ANSWERS, businessName: '  Peluquería Marta ' }, NOW);
    expect(profile).toEqual({
      schemaVersion: 1,
      businessName: 'Peluquería Marta',
      tools: [],
      completedAt: NOW.toISOString(),
    });
  });

  it('guarda el texto de "Otro" solo si se eligió "Otro"', () => {
    const withOther = toBusinessProfile(
      { ...EMPTY_ANSWERS, businessName: 'X', industry: 'other', industryOther: 'Veterinaria' },
      NOW,
    );
    expect(withOther.industryOther).toBe('Veterinaria');

    const withoutOther = toBusinessProfile(
      { ...EMPTY_ANSWERS, businessName: 'X', industry: 'beauty', industryOther: 'quedó escrito' },
      NOW,
    );
    expect(withoutOther.industryOther).toBeUndefined();
  });

  it('no repite herramientas', () => {
    const profile = toBusinessProfile(
      { ...EMPTY_ANSWERS, businessName: 'X', tools: ['whatsapp', 'whatsapp', 'email'] },
      NOW,
    );
    expect(profile.tools).toEqual(['whatsapp', 'email']);
  });
});
