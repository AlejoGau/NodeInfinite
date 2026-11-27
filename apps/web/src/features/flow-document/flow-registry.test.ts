import { processIdSchema } from '@nodeinfinite/contracts';
import { getFlowRoots } from '@nodeinfinite/flow-document';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Y from 'yjs';

import { FlowDocumentRegistry, type FlowStorageStatus } from './flow-registry';
import type { FlowPersistenceFactory } from './persistence';

const processId = processIdSchema.parse('p-1');

/** Persistencia controlable: cada apertura queda registrada y su whenSynced se resuelve o rechaza a mano. */
function controllablePersistence() {
  const opened: {
    name: string;
    doc: Y.Doc;
    resolve: () => void;
    reject: () => void;
    destroy: ReturnType<typeof vi.fn>;
  }[] = [];
  const factory: FlowPersistenceFactory = (name, doc) => {
    let resolve = () => {};
    let reject = () => {};
    const whenSynced = new Promise<void>((onResolve, onReject) => {
      resolve = () => onResolve();
      reject = () => onReject(new Error('disco'));
    });
    const destroy = vi.fn();
    opened.push({ name, doc, resolve, reject, destroy });
    return { whenSynced, destroy };
  };
  return { factory, opened };
}

function statusOf(registry: FlowDocumentRegistry): FlowStorageStatus {
  return registry.get(processId).getStatus();
}

describe('FlowDocumentRegistry', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('get no tiene efectos: no abre la persistencia y devuelve siempre el mismo handle', () => {
    const { factory, opened } = controllablePersistence();
    const registry = new FlowDocumentRegistry({ persistence: factory });
    const handle = registry.get(processId);

    expect(registry.get(processId)).toBe(handle);
    expect(handle.getStatus()).toBe('loading');
    expect(opened).toHaveLength(0);
    expect(handle.store.processId).toBe('p-1');
  });

  it('retain abre una sola vez con el nombre del documento y pasa a ready al sincronizar', async () => {
    const { factory, opened } = controllablePersistence();
    const registry = new FlowDocumentRegistry({ persistence: factory });
    const handle = registry.get(processId);
    const statuses: FlowStorageStatus[] = [];
    handle.subscribeStatus(() => statuses.push(handle.getStatus()));

    registry.retain(processId);
    registry.retain(processId);
    expect(opened).toHaveLength(1);
    expect(opened[0]?.name).toBe('process:p-1:flow');
    expect(opened[0]?.doc).toBe(handle.store.doc);

    opened[0]?.resolve();
    await vi.waitFor(() => expect(handle.getStatus()).toBe('ready'));
    expect(statuses).toEqual(['ready']);
    // initialize(): meta escrita y sin historia.
    expect(getFlowRoots(handle.store.doc).meta.get('processId')).toBe('p-1');
    expect(handle.store.getSnapshot().history.flowEditor.canUndo).toBe(false);
  });

  it('sin persistencia, con error o con timeout queda unavailable (y funciona en memoria)', async () => {
    const none = new FlowDocumentRegistry({ persistence: () => null });
    none.retain(processId);
    expect(statusOf(none)).toBe('unavailable');
    expect(getFlowRoots(none.get(processId).store.doc).meta.get('schemaVersion')).toBe(1);

    const failing = controllablePersistence();
    const withError = new FlowDocumentRegistry({ persistence: failing.factory });
    withError.retain(processId);
    failing.opened[0]?.reject();
    await vi.waitFor(() => expect(statusOf(withError)).toBe('unavailable'));

    const slow = controllablePersistence();
    const withTimeout = new FlowDocumentRegistry({ persistence: slow.factory, loadTimeoutMs: 4_000 });
    withTimeout.retain(processId);
    vi.advanceTimersByTime(3_999);
    expect(statusOf(withTimeout)).toBe('loading');
    vi.advanceTimersByTime(1);
    expect(statusOf(withTimeout)).toBe('unavailable');

    const throwing = new FlowDocumentRegistry({
      persistence: () => {
        throw new Error('sin IndexedDB');
      },
    });
    throwing.retain(processId);
    expect(statusOf(throwing)).toBe('unavailable');
  });

  it('libera después de releaseDelayMs sin referencias, salvo que alguien vuelva a retenerlo', () => {
    const { factory, opened } = controllablePersistence();
    const registry = new FlowDocumentRegistry({ persistence: factory, releaseDelayMs: 30_000 });
    const handle = registry.get(processId);

    const releaseA = registry.retain(processId);
    const releaseB = registry.retain(processId);
    releaseA();
    releaseA();
    vi.advanceTimersByTime(60_000);
    expect(registry.get(processId)).toBe(handle);

    releaseB();
    vi.advanceTimersByTime(29_000);
    const releaseC = registry.retain(processId);
    vi.advanceTimersByTime(60_000);
    expect(registry.get(processId)).toBe(handle);
    expect(opened).toHaveLength(1);

    releaseC();
    vi.advanceTimersByTime(30_000);
    expect(opened[0]?.destroy).toHaveBeenCalledOnce();
    const fresh = registry.get(processId);
    expect(fresh).not.toBe(handle);
    expect(fresh.getStatus()).toBe('loading');
    registry.retain(processId);
    expect(opened).toHaveLength(2);
  });

  it('acepta temporizadores inyectados y destroyAll libera todo', () => {
    const scheduled: (() => void)[] = [];
    const { factory, opened } = controllablePersistence();
    const registry = new FlowDocumentRegistry({
      persistence: factory,
      timers: {
        setTimeout: (fn) => scheduled.push(fn),
        clearTimeout: () => {},
      },
    });
    registry.retain(processId);
    expect(scheduled).toHaveLength(1);
    scheduled[0]?.();
    expect(statusOf(registry)).toBe('unavailable');

    registry.destroyAll();
    expect(opened[0]?.destroy).toHaveBeenCalledOnce();
  });
});
