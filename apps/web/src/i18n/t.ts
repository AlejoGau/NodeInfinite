import { messages, type MessageKey } from './es';

export type MessageParams = Readonly<Record<string, string | number>>;

/**
 * Reemplaza cada `{param}` por su valor. Solo toca `{palabra}`: unas llaves dobles como `}}` quedan como están.
 * Un parámetro que no viene deja el marcador a la vista, para que el texto incompleto se note.
 */
export function interpolate(template: string, params?: MessageParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.hasOwn(params, name) ? String(params[name]) : match,
  );
}

/** Devuelve el texto de una clave, reemplazando `{param}` por su valor. */
export function t(key: MessageKey, params?: MessageParams): string {
  return interpolate(messages[key], params);
}
