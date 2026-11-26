import {
  DRAFT_STEP_KINDS,
  MAX_DRAFT_NAME_LENGTH,
  MAX_DRAFT_STEPS,
  MAX_DRAFT_STEP_LENGTH,
  processDraftSchema,
  type ProcessDraft,
} from '@nodeinfinite/contracts';
import { z } from 'zod';

import { err, ok, type Result } from '../../../shared/result';
import type { AssistantRequest } from '../domain/assistant';
import { DEFAULT_PROCESS_NAME } from '../basic/vocabulary.es';
import { SYSTEM_PROMPT, describeContext } from './prompt.es';

/**
 * Cliente de Ollama: un servidor gratuito que corre modelos abiertos en la máquina del usuario.
 * Los datos no salen de esa máquina. En desarrollo se accede por el proxy de Vite (/ollama).
 */

export type LocalAiError =
  | { kind: 'unreachable' }
  | { kind: 'http'; status: number }
  | { kind: 'invalid-response' }
  | { kind: 'timeout' };

type FetchFn = typeof fetch;

const HISTORY_TURNS = 6;
const DEFAULT_TIMEOUT_MS = 90_000;

/** Lo que le pedimos al modelo que devuelva. El mismo schema genera el JSON Schema del pedido. */
const modelOutputSchema = z.object({
  reply: z.string(),
  processName: z.string(),
  steps: z.array(z.object({ text: z.string(), kind: z.enum(DRAFT_STEP_KINDS) })),
});
const MODEL_OUTPUT_JSON_SCHEMA = z.toJSONSchema(modelOutputSchema);

const chatResponseSchema = z.object({ message: z.object({ content: z.string() }) });
const tagsResponseSchema = z.object({ models: z.array(z.object({ name: z.string() })) });

export async function listLocalModels(
  baseUrl: string,
  fetchFn: FetchFn = fetch,
  signal?: AbortSignal,
): Promise<Result<string[], LocalAiError>> {
  const response = await request(fetchFn, `${baseUrl}/api/tags`, { method: 'GET' }, signal);
  if (!response.ok) return response;
  const parsed = tagsResponseSchema.safeParse(response.value);
  if (!parsed.success) return err({ kind: 'invalid-response' });
  return ok(parsed.data.models.map((model) => model.name));
}

export type LocalAiReply = { text: string; draft: ProcessDraft | null };

export class OllamaAssistant {
  private readonly fetchFn: FetchFn;
  private readonly timeoutMs: number;

  constructor(
    private readonly options: { baseUrl: string; model: string; fetch?: FetchFn; timeoutMs?: number },
  ) {
    this.fetchFn = options.fetch ?? fetch;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  get model(): string {
    return this.options.model;
  }

  async reply(req: AssistantRequest, signal?: AbortSignal): Promise<Result<LocalAiReply, LocalAiError>> {
    const body = {
      model: this.options.model,
      stream: false,
      format: MODEL_OUTPUT_JSON_SCHEMA,
      options: { temperature: 0.2 },
      messages: [
        { role: 'system', content: `${SYSTEM_PROMPT}\n\n${describeContext(req.context)}` },
        ...req.history.slice(-HISTORY_TURNS).map((turn) => ({ role: turn.role, content: turn.text })),
        { role: 'user', content: req.message },
      ],
    };

    const response = await request(
      this.fetchFn,
      `${this.options.baseUrl}/api/chat`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
      signal,
      this.timeoutMs,
    );
    if (!response.ok) return response;

    const chat = chatResponseSchema.safeParse(response.value);
    if (!chat.success) return err({ kind: 'invalid-response' });
    return parseModelOutput(chat.data.message.content, req.context.priority ?? DEFAULT_PROCESS_NAME);
  }
}

/** Lo que devuelve un modelo es una entrada externa: se valida y se acota antes de usarse. */
export function parseModelOutput(content: string, fallbackName: string): Result<LocalAiReply, LocalAiError> {
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    return err({ kind: 'invalid-response' });
  }
  const output = modelOutputSchema.safeParse(json);
  if (!output.success) return err({ kind: 'invalid-response' });

  const steps = output.data.steps
    .map((step) => ({ kind: step.kind, text: step.text.trim().slice(0, MAX_DRAFT_STEP_LENGTH) }))
    .filter((step) => step.text.length > 0)
    .slice(0, MAX_DRAFT_STEPS);

  const name = (output.data.processName.trim() || fallbackName).slice(0, MAX_DRAFT_NAME_LENGTH);
  const draft = steps.length >= 2 ? processDraftSchema.safeParse({ name, steps }) : null;

  return ok({ text: output.data.reply.trim(), draft: draft?.success ? draft.data : null });
}

async function request(
  fetchFn: FetchFn,
  url: string,
  init: RequestInit,
  signal?: AbortSignal,
  timeoutMs = 5_000,
): Promise<Result<unknown, LocalAiError>> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    const response = await fetchFn(url, { ...init, signal: combined });
    if (!response.ok) return err({ kind: 'http', status: response.status });
    return ok(await response.json());
  } catch (error) {
    // Una cancelación pedida por quien llama no es un error esperado: se propaga.
    if (signal?.aborted) throw error;
    if (timeout.aborted) return err({ kind: 'timeout' });
    return err({ kind: 'unreachable' });
  }
}
