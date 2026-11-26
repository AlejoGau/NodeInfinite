import { messages, type MessageKey } from './es';

type Params = Record<string, string | number>;

/** Devuelve el texto de una clave, reemplazando `{param}` por su valor. */
export function t(key: MessageKey, params?: Params): string {
  const template: string = messages[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}
