import type { AssistantReply, AssistantRequest, ProcessAssistant } from './domain/assistant';
import type { BasicAssistant } from './basic/basic-assistant';
import type { OllamaAssistant } from './local-ai/ollama-assistant';

/**
 * Usa la IA local si está disponible y, si falla por cualquier motivo esperado, responde en
 * modo básico avisando que se degradó. El usuario nunca se queda sin respuesta.
 */
export class AssistantWithFallback implements ProcessAssistant {
  constructor(
    private readonly localAi: OllamaAssistant | null,
    private readonly basic: BasicAssistant,
  ) {}

  async reply(request: AssistantRequest, signal?: AbortSignal): Promise<AssistantReply> {
    if (!this.localAi) return this.basic.reply(request);

    const result = await this.localAi.reply(request, signal);
    if (result.ok) return { kind: 'ai', text: result.value.text, draft: result.value.draft };

    const basicReply = await this.basic.reply(request);
    return basicReply.kind === 'basic' ? { ...basicReply, degraded: true } : basicReply;
  }
}
