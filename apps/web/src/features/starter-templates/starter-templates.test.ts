import { INDUSTRIES, PRIORITIES, processDraftSchema, type ProcessDraft } from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';

import { starterTemplateContent } from '../../i18n/es';
import { starterTemplateFor } from './starter-templates';

const allDrafts: readonly [string, ProcessDraft][] = Object.entries(starterTemplateContent).flatMap(
  ([priority, content]) => [
    [priority, content.base] as [string, ProcessDraft],
    ...Object.entries(content.byIndustry ?? {}).map(
      ([industry, draft]) => [`${priority}/${industry}`, draft] as [string, ProcessDraft],
    ),
  ],
);

describe('plantillas de arranque', () => {
  it('hay una plantilla por cada prioridad, menos «Otra cosa»', () => {
    expect(Object.keys(starterTemplateContent).sort()).toEqual(
      PRIORITIES.filter((priority) => priority !== 'other').sort(),
    );
  });

  it.each(allDrafts)('%s valida como borrador de proceso', (_, draft) => {
    expect(processDraftSchema.safeParse(draft).success).toBe(true);
  });

  it.each(allDrafts)('%s tiene de 4 a 7 pasos cortos y alguna decisión', (_, draft) => {
    expect(draft.steps.length).toBeGreaterThanOrEqual(4);
    expect(draft.steps.length).toBeLessThanOrEqual(7);
    for (const step of draft.steps) expect(step.text.split(/\s+/).length, step.text).toBeLessThanOrEqual(8);
    expect(draft.steps.some((step) => step.kind === 'decision')).toBe(true);
  });

  it('elige la redacción del rubro cuando existe y la general si no', () => {
    expect(starterTemplateFor({ priority: 'appointments', industry: 'beauty' })?.draft.name).toBe(
      'Turnos del salón',
    );
    expect(starterTemplateFor({ priority: 'appointments', industry: 'health' })?.draft.name).toBe(
      'Turnos de pacientes',
    );
    expect(starterTemplateFor({ priority: 'appointments', industry: 'education' })?.draft.name).toBe(
      'Turnos y reservas',
    );
    expect(starterTemplateFor({ priority: 'billing' })?.draft.name).toBe('Facturación y cobros');
  });

  it('sin prioridad o con «Otra cosa» no hay plantilla', () => {
    for (const industry of INDUSTRIES) {
      expect(starterTemplateFor({ priority: 'other', industry })).toBeNull();
      expect(starterTemplateFor({ industry })).toBeNull();
    }
  });
});
