import {
  BUSINESS_PROFILE_SCHEMA_VERSION,
  businessProfileSchema,
  type BusinessProfile,
  type CurrentTool,
  type Industry,
  type Priority,
  type TeamSize,
} from '@nodeinfinite/contracts';

/** Las 5 preguntas del cuestionario inicial, en orden. */
export const STEP_IDS = ['name', 'industry', 'teamSize', 'tools', 'priority'] as const;
export type StepId = (typeof STEP_IDS)[number];

/** Solo el nombre es obligatorio: el resto se puede omitir. */
export function isOptionalStep(step: StepId): boolean {
  return step !== 'name';
}

export type OnboardingAnswers = {
  businessName: string;
  industry: Industry | null;
  industryOther: string;
  teamSize: TeamSize | null;
  tools: CurrentTool[];
  priority: Priority | null;
  priorityOther: string;
};

export const EMPTY_ANSWERS: OnboardingAnswers = {
  businessName: '',
  industry: null,
  industryOther: '',
  teamSize: null,
  tools: [],
  priority: null,
  priorityOther: '',
};

export type StepValidation = 'ok' | 'name-required';

export function validateStep(step: StepId, answers: OnboardingAnswers): StepValidation {
  if (step === 'name' && answers.businessName.trim().length === 0) return 'name-required';
  return 'ok';
}

/** Lo que "Omitir" deja sin responder. */
export function clearStep(step: StepId, answers: OnboardingAnswers): OnboardingAnswers {
  switch (step) {
    case 'name':
      return answers;
    case 'industry':
      return { ...answers, industry: null, industryOther: '' };
    case 'teamSize':
      return { ...answers, teamSize: null };
    case 'tools':
      return { ...answers, tools: [] };
    case 'priority':
      return { ...answers, priority: null, priorityOther: '' };
  }
}

/** Convierte las respuestas en un perfil validado. El texto de "Otro" solo se guarda si se eligió "Otro". */
export function toBusinessProfile(answers: OnboardingAnswers, now: Date): BusinessProfile {
  const industryOther = answers.industry === 'other' ? answers.industryOther.trim() : '';
  const priorityOther = answers.priority === 'other' ? answers.priorityOther.trim() : '';

  return businessProfileSchema.parse({
    schemaVersion: BUSINESS_PROFILE_SCHEMA_VERSION,
    businessName: answers.businessName.trim(),
    ...(answers.industry ? { industry: answers.industry } : {}),
    ...(industryOther ? { industryOther } : {}),
    ...(answers.teamSize ? { teamSize: answers.teamSize } : {}),
    tools: [...new Set(answers.tools)],
    ...(answers.priority ? { priority: answers.priority } : {}),
    ...(priorityOther ? { priorityOther } : {}),
    completedAt: now.toISOString(),
  });
}
