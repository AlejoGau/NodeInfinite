import type { ProcessId } from '@nodeinfinite/contracts';
import type * as Y from 'yjs';

/**
 * Layout del documento Yjs del flujo de un proceso (docs/12-vista-tecnica.md §4.1):
 *
 * - meta:     { schemaVersion, processId }
 * - nodes:    nodeId → Y.Map con los campos planos del nodo y `parameters` (otro Y.Map, un valor por parámetro)
 * - edges:    edgeId → FlowEdge (inmutable: se crea o se borra)
 * - bindings: elementId → Binding (la clave es el elementId: un elemento tiene a lo sumo un vínculo)
 * - settings: errorProcessId?, maxConcurrentExecutions?
 *
 * Un Y.Map por nodo y otro por sus parámetros hace que mover un nodo y editar uno de sus parámetros a la vez no se pisen.
 */

export function flowDocumentName(processId: ProcessId): string {
  return `process:${processId}:flow`;
}

export type FlowRoots = {
  readonly meta: Y.Map<unknown>;
  readonly nodes: Y.Map<unknown>;
  readonly edges: Y.Map<unknown>;
  readonly bindings: Y.Map<unknown>;
  readonly settings: Y.Map<unknown>;
};

/** Obtener las raíces no escribe en el documento: no genera actualizaciones. */
export function getFlowRoots(doc: Y.Doc): FlowRoots {
  return {
    meta: doc.getMap<unknown>('meta'),
    nodes: doc.getMap<unknown>('nodes'),
    edges: doc.getMap<unknown>('edges'),
    bindings: doc.getMap<unknown>('bindings'),
    settings: doc.getMap<unknown>('settings'),
  };
}

/** Clave del Y.Map de parámetros dentro del Y.Map de un nodo. */
export const NODE_PARAMETERS_FIELD = 'parameters';

/** Campos planos del Y.Map de un nodo (todo menos `parameters`, que es un Y.Map). */
export const NODE_FIELDS = [
  'id',
  'key',
  'type',
  'typeVersion',
  'label',
  'position',
  'policy',
  'credentials',
  'parentId',
  'disabled',
] as const;
export type NodeField = (typeof NODE_FIELDS)[number];
