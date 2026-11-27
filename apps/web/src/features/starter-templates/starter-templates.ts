import type { BusinessProfile, ProcessDraft } from '@nodeinfinite/contracts';

import { starterTemplateContent, type StarterPriority } from '../../i18n/es';

export type StarterTemplate = {
  readonly priority: StarterPriority;
  readonly draft: ProcessDraft;
};

function isStarterPriority(priority: BusinessProfile['priority']): priority is StarterPriority {
  return priority !== undefined && priority !== 'other';
}

/**
 * La plantilla de arranque que corresponde a las respuestas del cuestionario: la de su prioridad, con la redacción
 * del rubro si existe. Sin prioridad, o con "Otra cosa", no hay plantilla y el arranque queda en el asistente.
 */
export function starterTemplateFor(
  profile: Pick<BusinessProfile, 'industry' | 'priority'>,
): StarterTemplate | null {
  const { priority, industry } = profile;
  if (!isStarterPriority(priority)) return null;
  const content = starterTemplateContent[priority];
  const draft = (industry === undefined ? undefined : content.byIndustry?.[industry]) ?? content.base;
  return { priority, draft };
}
