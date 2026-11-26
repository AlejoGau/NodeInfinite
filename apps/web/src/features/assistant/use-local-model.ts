import { useCallback, useEffect, useState } from 'react';

import { readString, writeString } from '../../shared/local-storage';
import { listLocalModels } from './local-ai/ollama-assistant';

export const LOCAL_AI_BASE_URL: string = import.meta.env.VITE_OLLAMA_URL ?? '/ollama';

const MODEL_PREFERENCE_KEY = 'nodeinfinite.assistant.model';

export type LocalModelStatus =
  | { state: 'checking' }
  | { state: 'available'; models: readonly string[]; selected: string }
  | { state: 'unavailable' };

/** Detecta si hay un modelo local (Ollama) instalado y recuerda cuál eligió el usuario. */
export function useLocalModel(baseUrl: string = LOCAL_AI_BASE_URL) {
  const [status, setStatus] = useState<LocalModelStatus>({ state: 'checking' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    listLocalModels(baseUrl, fetch, controller.signal)
      .then((result) => {
        if (!result.ok || result.value.length === 0) {
          setStatus({ state: 'unavailable' });
          return;
        }
        const preferred = readString(MODEL_PREFERENCE_KEY);
        const models = result.value;
        const selected = preferred && models.includes(preferred) ? preferred : (models[0] ?? '');
        setStatus({ state: 'available', models, selected });
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus({ state: 'unavailable' });
      });
    return () => controller.abort();
  }, [baseUrl, attempt]);

  const selectModel = useCallback((model: string) => {
    writeString(MODEL_PREFERENCE_KEY, model);
    setStatus((current) => (current.state === 'available' ? { ...current, selected: model } : current));
  }, []);

  const recheck = useCallback(() => {
    setStatus({ state: 'checking' });
    setAttempt((value) => value + 1);
  }, []);

  return { status, selectModel, recheck };
}
