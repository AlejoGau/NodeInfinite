import { z } from 'zod';

/**
 * Borrador de proceso que propone el asistente a partir de una descripción.
 * Todavía no está en el lienzo: el usuario lo acepta o lo descarta.
 */

export const DRAFT_STEP_KINDS = ['step', 'decision'] as const;
export type DraftStepKind = (typeof DRAFT_STEP_KINDS)[number];

export const MAX_DRAFT_STEPS = 12;
export const MAX_DRAFT_STEP_LENGTH = 120;
export const MAX_DRAFT_NAME_LENGTH = 60;

export const draftStepSchema = z.object({
  text: z.string().trim().min(1).max(MAX_DRAFT_STEP_LENGTH),
  kind: z.enum(DRAFT_STEP_KINDS),
});
export type DraftStep = z.infer<typeof draftStepSchema>;

export const processDraftSchema = z.object({
  name: z.string().trim().min(1).max(MAX_DRAFT_NAME_LENGTH),
  steps: z.array(draftStepSchema).min(2).max(MAX_DRAFT_STEPS),
});
export type ProcessDraft = z.infer<typeof processDraftSchema>;
