import { processIdSchema, type FlowDefinition, type ProcessId } from '@nodeinfinite/contracts';
import { ensureMeta, getFlowRoots, writeBinding, writeEdge, writeNode } from '@nodeinfinite/flow-document';
import type * as Y from 'yjs';

import { FlowStore, SYSTEM_ORIGIN, type FlowIdKind } from './flow-store';

const ID_PREFIX: Readonly<Record<FlowIdKind, string>> = { node: 'n', edge: 'e', binding: 'b' };

/** Ids secuenciales y legibles por clase: n1, n2…, e1…, b1… (con `idPrefix`, "a-n1"). */
export function sequentialFlowIds(idPrefix = ''): (kind?: FlowIdKind) => string {
  const counters: Record<FlowIdKind, number> = { node: 0, edge: 0, binding: 0 };
  return (kind = 'node') => {
    counters[kind] += 1;
    return `${idPrefix}${ID_PREFIX[kind]}${counters[kind]}`;
  };
}

/** Un FlowStore para tests, en memoria, con ids secuenciales. */
export function createTestFlowStore(
  options: { processId?: ProcessId | string; doc?: Y.Doc; idPrefix?: string } = {},
): FlowStore {
  return new FlowStore({
    processId: processIdSchema.parse(options.processId ?? 'process-1'),
    generateId: sequentialFlowIds(options.idPrefix),
    ...(options.doc ? { doc: options.doc } : {}),
  });
}

/** Escribe un flujo tal cual, con SYSTEM_ORIGIN: no entra en ninguna historia de deshacer. */
export function seedFlow(store: FlowStore, definition: Partial<Omit<FlowDefinition, 'schemaVersion'>>): void {
  const roots = getFlowRoots(store.doc);
  store.doc.transact(() => {
    ensureMeta(roots, store.processId);
    for (const node of definition.nodes ?? []) writeNode(roots, node);
    for (const edge of definition.edges ?? []) writeEdge(roots, edge);
    for (const binding of definition.bindings ?? []) writeBinding(roots, binding);
    for (const [name, value] of Object.entries(definition.settings ?? {})) {
      if (value !== undefined) roots.settings.set(name, value);
    }
  }, SYSTEM_ORIGIN);
}
