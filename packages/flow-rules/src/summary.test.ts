import type { CatalogNodeType } from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';

import { MAX_BUSINESS_SUMMARY_LENGTH, renderBusinessSummary } from './summary';
import { condition, kitchenSink, manualTrigger, sendEmail, wait } from './test-fixtures';

const describeTemplate = (template: string) => `[${template}]`;
const withSummary = (nodeType: CatalogNodeType, businessSummary: string): CatalogNodeType => ({
  ...nodeType,
  display: { ...nodeType.display, businessSummary },
});

describe('renderBusinessSummary', () => {
  it('texto fijo tal cual', () => {
    expect(renderBusinessSummary(manualTrigger, { parameters: {} }, describeTemplate)).toBe(
      'Empieza cuando alguien lo inicia a mano',
    );
  });

  it('valores fijos, enums con su enumLabel y defaults', () => {
    expect(renderBusinessSummary(wait, { parameters: { amount: 3, unit: 'days' } }, describeTemplate)).toBe(
      'Espera 3 días',
    );
    expect(renderBusinessSummary(wait, { parameters: {} }, describeTemplate)).toBe('Espera 1 horas');
    expect(renderBusinessSummary(condition, { parameters: { combine: 'any' } }, describeTemplate)).toBe(
      'Decide si alguna de las reglas se cumplen',
    );
  });

  it('las expresiones pasan por describe()', () => {
    expect(
      renderBusinessSummary(
        sendEmail,
        { parameters: { to: { $expr: '{{ nodes.a.output.email }}' } } },
        describeTemplate,
      ),
    ).toBe('Envía un email a [{{ nodes.a.output.email }}]');
  });

  it('faltantes, vacíos, listas y objetos como "…"', () => {
    expect(renderBusinessSummary(sendEmail, { parameters: {} }, describeTemplate)).toBe('Envía un email a …');
    expect(renderBusinessSummary(sendEmail, { parameters: { to: '' } }, describeTemplate)).toBe(
      'Envía un email a …',
    );
    expect(
      renderBusinessSummary(kitchenSink, { parameters: { choice: 'a', tags: ['x'] } }, describeTemplate),
    ).toBe('Prueba Opción A con …');
  });

  it('una interpolación rota o con un parámetro desconocido no tapa el resto', () => {
    const odd = withSummary(sendEmail, 'A {{ parameters.to }}, {{ parameters.nada }} y {{ ( }} fin');
    expect(renderBusinessSummary(odd, { parameters: { to: 'ana@ejemplo.com' } }, describeTemplate)).toBe(
      'A ana@ejemplo.com, … y … fin',
    );
  });

  it('corta en 240 caracteres', () => {
    const long = renderBusinessSummary(sendEmail, { parameters: { to: 'a'.repeat(400) } }, describeTemplate);
    expect(long).toHaveLength(MAX_BUSINESS_SUMMARY_LENGTH);
    expect(long.endsWith('…')).toBe(true);
  });
});
