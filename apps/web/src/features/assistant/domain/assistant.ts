import type { ProcessDraft } from '@nodeinfinite/contracts';

/**
 * Puerto del asistente (ADR-0013). La UI no sabe qué hay detrás: un modelo local, el modo básico
 * sin IA o, más adelante, un proveedor en la nube. Todas las implementaciones cumplen esta interfaz.
 */

/** Lo que el asistente sabe del negocio, ya en texto legible (sale del cuestionario inicial). */
export type AssistantContext = {
  businessName: string;
  industry?: string;
  teamSize?: string;
  tools: readonly string[];
  priority?: string;
};

export type ConversationTurn = { role: 'user' | 'assistant'; text: string };

export type AssistantRequest = {
  message: string;
  context: AssistantContext;
  /** Últimos turnos de la conversación, del más viejo al más nuevo. */
  history: readonly ConversationTurn[];
};

export type AssistantReply =
  /** Respuesta de un modelo de IA: texto libre y, si el mensaje describía un proceso, su borrador. */
  | { kind: 'ai'; text: string; draft: ProcessDraft | null }
  /** Modo básico: no conversa, solo arma el borrador. `degraded` indica que se quiso usar IA y falló. */
  | { kind: 'basic'; draft: ProcessDraft | null; degraded: boolean };

export interface ProcessAssistant {
  /** Nunca rechaza por errores esperados (modelo caído, respuesta inválida); solo si se cancela. */
  reply(request: AssistantRequest, signal?: AbortSignal): Promise<AssistantReply>;
}
