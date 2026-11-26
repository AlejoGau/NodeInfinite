import type { BusinessProfile, ProcessDraft } from '@nodeinfinite/contracts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { assistantExamples } from '../../i18n/es';
import { t } from '../../i18n/t';
import { newId } from '../../shared/ids';
import { buildAssistantContext } from './assistant-context';
import type { AssistantReply, ConversationTurn, ProcessAssistant } from './domain/assistant';

export type DraftState = 'pending' | 'added' | 'discarded';

export type ChatMessage =
  | { id: string; role: 'user'; text: string }
  | {
      id: string;
      role: 'assistant';
      text: string;
      draft: ProcessDraft | null;
      draftState: DraftState;
      /** Marco creado al aceptar el borrador, para poder mostrarlo. */
      frameId?: string;
      notice?: string;
      example?: string;
    };

function greeting(profile: BusinessProfile): ChatMessage {
  return {
    id: newId(),
    role: 'assistant',
    text: t('assistant.greeting', { business: profile.businessName }),
    draft: null,
    draftState: 'pending',
    example: assistantExamples[profile.priority ?? 'default'],
  };
}

/** Convierte la respuesta del asistente en un mensaje; los textos del modo básico salen del i18n. */
function toAssistantMessage(reply: AssistantReply): ChatMessage {
  const draftText = reply.draft ? t('assistant.basic.draftReply', { count: reply.draft.steps.length }) : '';
  const base = { id: newId(), role: 'assistant' as const, draft: reply.draft, draftState: 'pending' as const };

  if (reply.kind === 'ai') {
    return { ...base, text: reply.text || draftText || t('assistant.basic.needSteps') };
  }
  const text = reply.draft ? draftText : t('assistant.basic.needSteps');
  return reply.degraded ? { ...base, text, notice: t('assistant.fallbackNotice') } : { ...base, text };
}

function toHistory(messages: readonly ChatMessage[]): ConversationTurn[] {
  // El saludo no aporta al modelo: se manda solo lo que se conversó.
  return messages.slice(1).map((message) => ({ role: message.role, text: message.text }));
}

/** Estado de la conversación. Vive fuera del panel: cerrar el panel no borra lo hablado. */
export function useAssistantConversation(profile: BusinessProfile, assistant: ProcessAssistant) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [greeting(profile)]);
  const [pending, setPending] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);
  const context = useMemo(() => buildAssistantContext(profile), [profile]);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const send = useCallback(
    async (text: string) => {
      const message = text.trim();
      if (!message || pending) return;

      const userMessage: ChatMessage = { id: newId(), role: 'user', text: message };
      const history = toHistory(messages);
      setMessages((current) => [...current, userMessage]);
      setPending(true);

      const controller = new AbortController();
      controllerRef.current = controller;
      try {
        const reply = await assistant.reply({ message, context, history }, controller.signal);
        setMessages((current) => [...current, toAssistantMessage(reply)]);
      } catch {
        if (controller.signal.aborted) return;
        setMessages((current) => [
          ...current,
          { id: newId(), role: 'assistant', text: t('assistant.error'), draft: null, draftState: 'pending' },
        ]);
      } finally {
        if (!controller.signal.aborted) setPending(false);
      }
    },
    [assistant, context, messages, pending],
  );

  const updateAssistantMessage = useCallback(
    (id: string, patch: { draftState: DraftState; frameId?: string }) => {
      setMessages((current) =>
        current.map((message) => (message.id === id && message.role === 'assistant' ? { ...message, ...patch } : message)),
      );
    },
    [],
  );

  return {
    messages,
    pending,
    send,
    markAdded: (id: string, frameId: string) => updateAssistantMessage(id, { draftState: 'added', frameId }),
    markDiscarded: (id: string) => updateAssistantMessage(id, { draftState: 'discarded' }),
  };
}

export type AssistantConversation = ReturnType<typeof useAssistantConversation>;
