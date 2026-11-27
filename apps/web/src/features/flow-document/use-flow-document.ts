import type { ProcessId } from '@nodeinfinite/contracts';
import { useEffect, useMemo, useSyncExternalStore } from 'react';

import type { FlowStorageStatus } from './flow-registry';
import { useFlowRegistry } from './flow-registry-context';
import type { FlowSnapshot, FlowStore } from './flow-store';

/**
 * El documento del flujo de un proceso, retenido mientras el componente está montado. `get` en useMemo (sin efectos),
 * `retain` en un efecto con limpieza y el estado de la carga con useSyncExternalStore.
 */
export function useFlowDocument(processId: ProcessId): { store: FlowStore; status: FlowStorageStatus } {
  const registry = useFlowRegistry();
  const handle = useMemo(() => registry.get(processId), [registry, processId]);
  useEffect(() => registry.retain(processId), [registry, processId]);
  const status = useSyncExternalStore(handle.subscribeStatus, handle.getStatus, handle.getStatus);
  return { store: handle.store, status };
}

export function useFlowSnapshot(store: FlowStore): FlowSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
