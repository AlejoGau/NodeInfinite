import {
  MAX_DRAFT_NAME_LENGTH,
  MAX_DRAFT_STEPS,
  MAX_DRAFT_STEP_LENGTH,
  processDraftSchema,
  type DraftStep,
  type ProcessDraft,
} from '@nodeinfinite/contracts';

import type { AssistantReply, AssistantRequest, ProcessAssistant } from '../domain/assistant';
import {
  DECISION_PREFIXES,
  DEFAULT_PROCESS_NAME,
  LEADING_FILLERS,
  PROCESS_NAME_HINTS,
  SEQUENCE_CONNECTORS,
} from './vocabulary.es';

/**
 * Modo básico: arma el proceso sin IA, separando la descripción en pasos.
 * Es gratis, funciona sin conexión y es determinista. Es también el respaldo cuando la IA falla.
 */
export class BasicAssistant implements ProcessAssistant {
  async reply(request: AssistantRequest): Promise<AssistantReply> {
    const fallbackName = request.context.priority ?? DEFAULT_PROCESS_NAME;
    return { kind: 'basic', draft: draftFromDescription(request.message, fallbackName), degraded: false };
  }
}

const NUMBERED_ITEM = /^\s*(?:\d+[.)-]|[-•*])\s+/gm;
const STRONG_SEPARATOR = /\n+|[.;!]+(?=\s|$)|\s*(?:->|→|=>)\s*/;
const QUESTION_END = /\?/g;
const MARK = '\u0000';

const connectorPattern = new RegExp(
  `\\s*,?\\s*(?<![\\p{L}])(?:${SEQUENCE_CONNECTORS.map(escapeRegExp).join('|')})(?![\\p{L}])\\s*,?\\s*`,
  'iu',
);
const fillerPattern = new RegExp(`^(?:${LEADING_FILLERS.map(escapeRegExp).join('|')})(?![\\p{L}])\\s*,?\\s*`, 'iu');

export function draftFromDescription(description: string, fallbackName: string): ProcessDraft | null {
  const steps = splitIntoSteps(description);
  if (steps.length < 2) return null;
  const name = (guessProcessName(description) ?? fallbackName).slice(0, MAX_DRAFT_NAME_LENGTH);
  return processDraftSchema.parse({ name, steps });
}

export function splitIntoSteps(description: string): DraftStep[] {
  const normalized = description.replace(NUMBERED_ITEM, '').replace(QUESTION_END, `?${MARK}`);

  let segments = normalized
    .split(MARK)
    .flatMap((part) => part.split(STRONG_SEPARATOR))
    .flatMap((part) => part.split(connectorPattern));

  // Sin separadores claros, una lista con comas también sirve: "recibo el pedido, lo preparo, lo envío".
  if (segments.filter(hasContent).length < 2) {
    const byComma = normalized.split(/,\s*/);
    if (byComma.filter(hasContent).length >= 3) segments = byComma;
  }

  const steps: DraftStep[] = [];
  for (const segment of segments) {
    const text = cleanStep(segment);
    if (!hasContent(text)) continue;
    if (steps.at(-1)?.text.toLowerCase() === text.toLowerCase()) continue;
    steps.push({ text, kind: isDecision(text) ? 'decision' : 'step' });
    if (steps.length === MAX_DRAFT_STEPS) break;
  }
  return steps;
}

export function guessProcessName(description: string): string | null {
  return PROCESS_NAME_HINTS.find(({ pattern }) => pattern.test(description))?.name ?? null;
}

function cleanStep(segment: string): string {
  let text = segment.replace(/\s+/g, ' ').trim();
  let previous = '';
  while (previous !== text) {
    previous = text;
    text = text.replace(fillerPattern, '').trim();
  }
  text = text.replace(/^[,:\s]+|[,:;\s]+$/g, '');
  if (text.length > MAX_DRAFT_STEP_LENGTH) {
    const cut = text.slice(0, MAX_DRAFT_STEP_LENGTH - 1);
    text = `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 1))}…`;
  }
  return capitalize(text);
}

function isDecision(text: string): boolean {
  const lower = text.toLowerCase();
  return text.endsWith('?') || DECISION_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

function hasContent(text: string): boolean {
  return text.trim().length >= 3 && /\p{L}/u.test(text);
}

function capitalize(text: string): string {
  const first = text.charAt(0);
  // "¿es un reclamo?" → "¿Es un reclamo?"
  if (first === '¿') return `¿${capitalize(text.slice(1))}`;
  return first.toLocaleUpperCase('es') + text.slice(1);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
