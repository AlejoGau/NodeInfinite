import { v7 as uuidv7 } from 'uuid';

/** Identificadores UUIDv7: ordenan por fecha. Ver docs/04-modelo-de-dominio.md#convenciones-generales. */
export function newId(): string {
  return uuidv7();
}

export type IdGenerator = () => string;
