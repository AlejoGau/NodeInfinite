import { z } from 'zod';

/**
 * Perfil del negocio: las respuestas del cuestionario inicial.
 * Los textos visibles de cada opción viven en el i18n de la app; acá solo están los valores estables.
 */

export const BUSINESS_PROFILE_SCHEMA_VERSION = 1;

export const INDUSTRIES = [
  'beauty',
  'retail',
  'food',
  'health',
  'professional_services',
  'education',
  'manufacturing',
  'other',
] as const;
export type Industry = (typeof INDUSTRIES)[number];

export const TEAM_SIZES = ['solo', 'small', 'medium', 'large', 'enterprise'] as const;
export type TeamSize = (typeof TEAM_SIZES)[number];

export const CURRENT_TOOLS = [
  'whatsapp',
  'email',
  'spreadsheets',
  'calendar',
  'management_system',
  'paper',
  'other',
] as const;
export type CurrentTool = (typeof CURRENT_TOOLS)[number];

export const PRIORITIES = [
  'appointments',
  'sales',
  'customer_service',
  'billing',
  'inventory',
  'team_tasks',
  'other',
] as const;
export type Priority = (typeof PRIORITIES)[number];

export const MAX_BUSINESS_NAME_LENGTH = 80;
export const MAX_OTHER_TEXT_LENGTH = 120;

const otherText = z.string().trim().max(MAX_OTHER_TEXT_LENGTH);

export const businessProfileSchema = z.object({
  schemaVersion: z.literal(BUSINESS_PROFILE_SCHEMA_VERSION),
  businessName: z.string().trim().min(1).max(MAX_BUSINESS_NAME_LENGTH),
  industry: z.enum(INDUSTRIES).optional(),
  industryOther: otherText.optional(),
  teamSize: z.enum(TEAM_SIZES).optional(),
  tools: z.array(z.enum(CURRENT_TOOLS)).max(CURRENT_TOOLS.length),
  priority: z.enum(PRIORITIES).optional(),
  priorityOther: otherText.optional(),
  completedAt: z.iso.datetime(),
});

export type BusinessProfile = z.infer<typeof businessProfileSchema>;
