import { describe, expect, it, vi } from 'vitest';

import { AssistantWithFallback } from '../assistant-with-fallback';
import { BasicAssistant } from '../basic/basic-assistant';
import type { AssistantRequest } from '../domain/assistant';
import { OllamaAssistant, listLocalModels, parseModelOutput } from './ollama-assistant';

const REQUEST: AssistantRequest = {
  message: 'El cliente pide turno. Reviso la agenda. Le confirmo.',
  context: { businessName: 'Peluquería Marta', tools: ['WhatsApp'], priority: 'Turnos y reservas' },
  history: [],
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function chatWith(content: unknown) {
  return vi.fn<typeof fetch>(async () => jsonResponse({ message: { content: JSON.stringify(content) } }));
}

describe('parseModelOutput', () => {
  it('arma el borrador con lo que devolvió el modelo', () => {
    const result = parseModelOutput(
      JSON.stringify({
        reply: 'Listo, armé tu proceso de turnos.',
        processName: 'Turnos',
        steps: [
          { text: 'Cliente pide turno', kind: 'step' },
          { text: '¿Hay lugar?', kind: 'decision' },
        ],
      }),
      'Respaldo',
    );
    expect(result).toEqual({
      ok: true,
      value: {
        text: 'Listo, armé tu proceso de turnos.',
        draft: {
          name: 'Turnos',
          steps: [
            { text: 'Cliente pide turno', kind: 'step' },
            { text: '¿Hay lugar?', kind: 'decision' },
          ],
        },
      },
    });
  });

  it('sin pasos suficientes responde sin borrador', () => {
    const result = parseModelOutput(JSON.stringify({ reply: '¿Cómo empieza?', processName: '', steps: [] }), 'X');
    expect(result).toEqual({ ok: true, value: { text: '¿Cómo empieza?', draft: null } });
  });

  it('acota pasos demasiado largos y usa el nombre de respaldo', () => {
    const result = parseModelOutput(
      JSON.stringify({
        reply: '',
        processName: '  ',
        steps: [
          { text: 'x'.repeat(500), kind: 'step' },
          { text: 'Fin', kind: 'step' },
        ],
      }),
      'Respaldo',
    );
    expect(result.ok && result.value.draft?.name).toBe('Respaldo');
    expect(result.ok && result.value.draft?.steps[0]?.text.length).toBe(120);
  });

  it('rechaza lo que no es JSON o no respeta el formato', () => {
    expect(parseModelOutput('no es json', 'X')).toEqual({ ok: false, error: { kind: 'invalid-response' } });
    expect(parseModelOutput(JSON.stringify({ reply: 1 }), 'X')).toEqual({
      ok: false,
      error: { kind: 'invalid-response' },
    });
  });
});

describe('OllamaAssistant', () => {
  it('manda el contexto del negocio y pide la respuesta con schema', async () => {
    const fetchFn = chatWith({ reply: 'Ok', processName: 'Turnos', steps: [] });
    await new OllamaAssistant({ baseUrl: '/ollama', model: 'qwen2.5:7b', fetch: fetchFn }).reply(REQUEST);

    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe('/ollama/api/chat');
    const body = JSON.parse(String(init?.body));
    expect(body).toMatchObject({ model: 'qwen2.5:7b', stream: false });
    expect(body.format).toHaveProperty('properties.steps');
    expect(body.messages[0].content).toContain('Peluquería Marta');
    expect(body.messages.at(-1)).toEqual({ role: 'user', content: REQUEST.message });
  });

  it('informa cuando el servidor no responde', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => {
      throw new TypeError('Failed to fetch');
    });
    const result = await new OllamaAssistant({ baseUrl: '/ollama', model: 'm', fetch: fetchFn }).reply(REQUEST);
    expect(result).toEqual({ ok: false, error: { kind: 'unreachable' } });
  });

  it('informa los errores HTTP', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => jsonResponse({ error: 'model not found' }, 404));
    const result = await new OllamaAssistant({ baseUrl: '/ollama', model: 'm', fetch: fetchFn }).reply(REQUEST);
    expect(result).toEqual({ ok: false, error: { kind: 'http', status: 404 } });
  });
});

describe('listLocalModels', () => {
  it('devuelve los nombres de los modelos instalados', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => jsonResponse({ models: [{ name: 'llama3.1:8b' }] }));
    expect(await listLocalModels('/ollama', fetchFn)).toEqual({ ok: true, value: ['llama3.1:8b'] });
  });
});

describe('AssistantWithFallback', () => {
  it('sin IA local responde en modo básico, sin marcar degradado', async () => {
    const reply = await new AssistantWithFallback(null, new BasicAssistant()).reply(REQUEST);
    expect(reply).toMatchObject({ kind: 'basic', degraded: false });
  });

  it('si la IA local falla, responde en modo básico y lo avisa', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => jsonResponse({}, 500));
    const localAi = new OllamaAssistant({ baseUrl: '/ollama', model: 'm', fetch: fetchFn });
    const reply = await new AssistantWithFallback(localAi, new BasicAssistant()).reply(REQUEST);
    expect(reply).toMatchObject({ kind: 'basic', degraded: true, draft: { name: 'Turnos y reservas' } });
  });

  it('si la IA local responde, usa su respuesta', async () => {
    const fetchFn = chatWith({ reply: 'Hola', processName: '', steps: [] });
    const localAi = new OllamaAssistant({ baseUrl: '/ollama', model: 'm', fetch: fetchFn });
    const reply = await new AssistantWithFallback(localAi, new BasicAssistant()).reply(REQUEST);
    expect(reply).toEqual({ kind: 'ai', text: 'Hola', draft: null });
  });
});
