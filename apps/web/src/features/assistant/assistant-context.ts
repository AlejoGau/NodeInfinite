import type { BusinessProfile } from '@nodeinfinite/contracts';

import { industryLabels, priorityLabels, teamSizeLabels, toolLabels } from '../../i18n/es';
import type { AssistantContext } from './domain/assistant';

/** Traduce el perfil del cuestionario a texto legible para el asistente. */
export function buildAssistantContext(profile: BusinessProfile): AssistantContext {
  const industry =
    profile.industry === 'other' ? profile.industryOther : profile.industry ? industryLabels[profile.industry] : undefined;
  const priority =
    profile.priority === 'other' ? profile.priorityOther : profile.priority ? priorityLabels[profile.priority] : undefined;

  return {
    businessName: profile.businessName,
    ...(industry ? { industry } : {}),
    ...(profile.teamSize ? { teamSize: teamSizeLabels[profile.teamSize] } : {}),
    tools: profile.tools.map((tool) => toolLabels[tool]),
    ...(priority ? { priority } : {}),
  };
}
