import type { AssistantContext } from '../domain/assistant';

/** Instrucciones para el modelo local. En español, porque es el idioma de la conversación. */
export const SYSTEM_PROMPT = `Sos el asistente de NodeInfinite. Ayudás a dueños y equipos de negocios a describir sus procesos para dibujarlos en un lienzo.

Reglas:
- Respondé en español, en tono cercano, breve (máximo dos oraciones) y sin tecnicismos.
- Si el mensaje describe un proceso, extraé sus pasos en el orden en que ocurren. Cada paso es una frase corta (máximo 8 palabras) que dice qué pasa o quién hace qué.
- Marcá con kind "decision" los pasos que son una pregunta o una bifurcación ("¿Hay lugar en la agenda?"). El resto va con kind "step".
- No inventes pasos que el usuario no mencionó.
- processName es un nombre corto para el proceso (máximo 4 palabras).
- Si el mensaje no describe un proceso, dejá steps vacío y en reply hacé una pregunta que ayude a contarlo paso por paso.
- Respondé solo con el JSON pedido.`;

export function describeContext(context: AssistantContext): string {
  const lines = [`Negocio: ${context.businessName}`];
  if (context.industry) lines.push(`Rubro: ${context.industry}`);
  if (context.teamSize) lines.push(`Personas que trabajan: ${context.teamSize}`);
  if (context.tools.length > 0) lines.push(`Usan hoy: ${context.tools.join(', ')}`);
  if (context.priority) lines.push(`Quieren ordenar primero: ${context.priority}`);
  return `Contexto del negocio (del cuestionario inicial):\n${lines.join('\n')}`;
}
