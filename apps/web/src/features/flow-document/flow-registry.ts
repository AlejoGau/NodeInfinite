import type { ProcessId } from '@nodeinfinite/contracts';
import { flowDocumentName } from '@nodeinfinite/flow-document';
import * as Y from 'yjs';

import type { IdGenerator } from '../../shared/ids';
import { FlowStore } from './flow-store';
import type { FlowPersistence, FlowPersistenceFactory } from './persistence';

export type FlowStorageStatus = 'loading' | 'ready' | 'unavailable';

export interface FlowDocumentHandle {
  readonly processId: ProcessId;
  readonly store: FlowStore;
  getStatus(): FlowStorageStatus;
  subscribeStatus(listener: () => void): () => void;
}

export type RegistryTimers = {
  setTimeout(fn: () => void, ms: number): number;
  clearTimeout(id: number): void;
};

const DEFAULT_RELEASE_DELAY_MS = 30_000;
/** Como el tablero: si el disco no contesta en 4 s, se trabaja en memoria. */
const DEFAULT_LOAD_TIMEOUT_MS = 4_000;

const defaultTimers: RegistryTimers = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (id) => globalThis.clearTimeout(id),
};

class Entry implements FlowDocumentHandle {
  readonly doc = new Y.Doc();
  readonly store: FlowStore;
  references = 0;
  opened = false;
  destroyed = false;
  persistence: FlowPersistence | null = null;
  releaseTimer: number | null = null;
  loadTimer: number | null = null;
  private status: FlowStorageStatus = 'loading';
  private readonly listeners = new Set<() => void>();

  constructor(
    readonly processId: ProcessId,
    generateId: IdGenerator | undefined,
  ) {
    this.store = new FlowStore({ processId, doc: this.doc, ...(generateId ? { generateId } : {}) });
  }

  readonly getStatus = (): FlowStorageStatus => this.status;

  readonly subscribeStatus = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  setStatus(status: FlowStorageStatus): void {
    if (this.status === status) return;
    this.status = status;
    for (const listener of this.listeners) listener();
  }
}

/**
 * Los documentos de flujo abiertos, con conteo de referencias (docs/12-vista-tecnica.md §9.2): el tablero retiene el
 * flujo de cada marco y la vista técnica el de su proceso; el documento se abre una sola vez y se libera
 * `releaseDelayMs` después de que nadie lo usa.
 */
export class FlowDocumentRegistry {
  private readonly persistence: FlowPersistenceFactory;
  private readonly generateId: IdGenerator | undefined;
  private readonly releaseDelayMs: number;
  private readonly loadTimeoutMs: number;
  private readonly timers: RegistryTimers;
  private readonly entries = new Map<ProcessId, Entry>();

  constructor(options: {
    persistence: FlowPersistenceFactory;
    generateId?: IdGenerator;
    releaseDelayMs?: number;
    loadTimeoutMs?: number;
    timers?: RegistryTimers;
  }) {
    this.persistence = options.persistence;
    this.generateId = options.generateId;
    this.releaseDelayMs = options.releaseDelayMs ?? DEFAULT_RELEASE_DELAY_MS;
    this.loadTimeoutMs = options.loadTimeoutMs ?? DEFAULT_LOAD_TIMEOUT_MS;
    this.timers = options.timers ?? defaultTimers;
  }

  /** Sin efectos: crea el handle (store + 'loading') la primera vez. Se puede llamar durante el render. */
  get(processId: ProcessId): FlowDocumentHandle {
    return this.entry(processId);
  }

  /**
   * Efecto: +1 referencia. De 0 a 1 abre la persistencia. La función devuelta libera; sin referencias, se destruye
   * después de releaseDelayMs (si nadie volvió a retenerlo).
   */
  retain(processId: ProcessId): () => void {
    const entry = this.entry(processId);
    entry.references += 1;
    if (entry.releaseTimer !== null) {
      this.timers.clearTimeout(entry.releaseTimer);
      entry.releaseTimer = null;
    }
    if (!entry.opened) this.open(entry);

    let released = false;
    return () => {
      if (released) return;
      released = true;
      entry.references -= 1;
      if (entry.references > 0 || entry.destroyed) return;
      entry.releaseTimer = this.timers.setTimeout(() => this.destroyEntry(entry), this.releaseDelayMs);
    };
  }

  destroyAll(): void {
    for (const entry of [...this.entries.values()]) this.destroyEntry(entry);
  }

  private entry(processId: ProcessId): Entry {
    let entry = this.entries.get(processId);
    if (!entry) {
      entry = new Entry(processId, this.generateId);
      this.entries.set(processId, entry);
    }
    return entry;
  }

  /** Al resolverse whenSynced: initialize() y 'ready'. Sin persistencia, error o timeout: initialize() y 'unavailable'. */
  private open(entry: Entry): void {
    entry.opened = true;
    try {
      entry.persistence = this.persistence(flowDocumentName(entry.processId), entry.doc);
    } catch {
      entry.persistence = null;
    }
    const persistence = entry.persistence;
    if (!persistence) {
      this.settle(entry, 'unavailable');
      return;
    }

    entry.loadTimer = this.timers.setTimeout(() => {
      entry.loadTimer = null;
      this.settle(entry, 'unavailable');
    }, this.loadTimeoutMs);

    persistence.whenSynced.then(
      () => {
        if (entry.destroyed) return;
        // Si llega después del timeout, el disco funciona: los datos ya se fusionaron en el documento.
        if (entry.getStatus() === 'unavailable') entry.setStatus('ready');
        else this.settle(entry, 'ready');
      },
      () => this.settle(entry, 'unavailable'),
    );
  }

  private settle(entry: Entry, status: Exclude<FlowStorageStatus, 'loading'>): void {
    if (entry.destroyed || entry.getStatus() !== 'loading') return;
    if (entry.loadTimer !== null) {
      this.timers.clearTimeout(entry.loadTimer);
      entry.loadTimer = null;
    }
    entry.store.initialize();
    entry.setStatus(status);
  }

  private destroyEntry(entry: Entry): void {
    if (entry.destroyed) return;
    entry.destroyed = true;
    if (entry.releaseTimer !== null) this.timers.clearTimeout(entry.releaseTimer);
    if (entry.loadTimer !== null) this.timers.clearTimeout(entry.loadTimer);
    if (this.entries.get(entry.processId) === entry) this.entries.delete(entry.processId);
    entry.store.destroy();
    void Promise.resolve(entry.persistence?.destroy()).catch(() => {});
    entry.doc.destroy();
  }
}
