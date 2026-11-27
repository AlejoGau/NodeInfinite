import type { CatalogIndex, NodeId } from '@nodeinfinite/contracts';
import {
  createFlowValidator,
  type BoardContext,
  type FlowValidationResult,
  type FlowValidator,
} from '@nodeinfinite/flow-rules';
import { useCallback, useSyncExternalStore } from 'react';

import type { FlowStore } from '../../flow-document';

export type NodeIssueSummary = { readonly errors: number; readonly warnings: number };

/** El resumen de un nodo sin problemas: una sola referencia para todos. */
export const EMPTY_SUMMARY: NodeIssueSummary = Object.freeze({ errors: 0, warnings: 0 });

export const VALIDATION_DEBOUNCE_MS = 120;

export type ScheduleFn = (callback: () => void, ms: number) => () => void;

const defaultSchedule: ScheduleFn = (callback, ms) => {
  const timer = setTimeout(callback, ms);
  return () => clearTimeout(timer);
};

/**
 * Valida el borrador mientras se edita (docs/12-vista-tecnica.md §9.9): espera 120 ms después del último cambio,
 * reutiliza el análisis de los nodos que no cambiaron (createFlowValidator) y da a cada tarjeta su resumen con una
 * referencia estable, para que solo se vuelva a dibujar la que cambió.
 */
export class FlowValidationService {
  private readonly store: FlowStore;
  private readonly getBoardContext: () => BoardContext | undefined;
  private readonly debounceMs: number;
  private readonly schedule: ScheduleFn;
  private readonly validator: FlowValidator;
  private readonly listeners = new Set<() => void>();
  /** null mientras no escucha al store: antes de start() y después de dispose(). */
  private unsubscribeStore: (() => void) | null = null;

  private result: FlowValidationResult;
  /** Revisión del store que refleja `result`; null si pudo quedar vieja (después de dispose()). */
  private validatedRevision: number | null;
  private summaries = new Map<NodeId, NodeIssueSummary>();
  private cancelPending: (() => void) | null = null;

  constructor(options: {
    store: FlowStore;
    catalog: CatalogIndex;
    getBoardContext: () => BoardContext | undefined;
    debounceMs?: number;
    schedule?: ScheduleFn;
  }) {
    this.store = options.store;
    this.getBoardContext = options.getBoardContext;
    this.debounceMs = options.debounceMs ?? VALIDATION_DEBOUNCE_MS;
    this.schedule = options.schedule ?? defaultSchedule;
    this.validator = createFlowValidator({ catalog: options.catalog, mode: 'draft' });
    this.validatedRevision = this.store.getSnapshot().revision;
    this.result = this.validate();
    this.summaries = summarize(this.result, this.summaries);
  }

  private get listening(): boolean {
    return this.unsubscribeStore !== null;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSnapshot = (): FlowValidationResult => this.result;

  /** Misma referencia si no cambió; EMPTY_SUMMARY compartido si no hay issues. */
  getNodeSummary(nodeId: NodeId): NodeIssueSummary {
    return this.summaries.get(nodeId) ?? EMPTY_SUMMARY;
  }

  /** Revalida ya, sin esperar: cuando cambia el tablero (los vínculos dependen de él). Sin start() no hace nada. */
  refresh(): void {
    if (!this.listening) return;
    this.cancelPending?.();
    this.cancelPending = null;
    this.validatedRevision = this.store.getSnapshot().revision;
    this.result = this.validate();
    this.summaries = summarize(this.result, this.summaries);
    for (const listener of this.listeners) listener();
  }

  /**
   * Empieza a escuchar el store; el constructor no se suscribe, para que una instancia creada y descartada (el
   * montaje doble de StrictMode, un render que no se confirma) no quede escuchando para siempre. Se llama desde un
   * efecto, cuya limpieza llama a dispose(); después de dispose() se puede volver a llamar. Revalida si el store cambió
   * mientras no escuchaba. Si ya escucha, no hace nada.
   */
  start(): void {
    if (this.listening) return;
    this.unsubscribeStore = this.store.subscribe(() => this.scheduleValidation());
    if (this.validatedRevision !== this.store.getSnapshot().revision) this.refresh();
  }

  dispose(): void {
    if (this.unsubscribeStore === null) return;
    this.cancelPending?.();
    this.cancelPending = null;
    this.unsubscribeStore();
    this.unsubscribeStore = null;
    // El tablero también pudo cambiar mientras no escucha: el próximo start() revalida sí o sí.
    this.validatedRevision = null;
  }

  private scheduleValidation(): void {
    if (!this.listening) return;
    this.cancelPending?.();
    this.cancelPending = this.schedule(() => {
      this.cancelPending = null;
      this.refresh();
    }, this.debounceMs);
  }

  private validate(): FlowValidationResult {
    const snapshot = this.store.getSnapshot();
    const board = this.getBoardContext();
    return this.validator.validate(snapshot.definition, {
      ignoredEntries: snapshot.ignoredEntries,
      ...(board ? { board } : {}),
    });
  }
}

/** Cuenta errores y advertencias por nodo, reutilizando el objeto anterior si las cuentas no cambiaron. */
function summarize(
  result: FlowValidationResult,
  previous: ReadonlyMap<NodeId, NodeIssueSummary>,
): Map<NodeId, NodeIssueSummary> {
  const next = new Map<NodeId, NodeIssueSummary>();
  for (const [nodeId, diagnostics] of result.byNodeId) {
    let errors = 0;
    let warnings = 0;
    for (const diagnostic of diagnostics) {
      if (diagnostic.severity === 'error') errors += 1;
      else warnings += 1;
    }
    if (errors === 0 && warnings === 0) continue;
    const prior = previous.get(nodeId);
    next.set(nodeId, prior?.errors === errors && prior.warnings === warnings ? prior : { errors, warnings });
  }
  return next;
}

export function useFlowValidation(service: FlowValidationService): FlowValidationResult {
  return useSyncExternalStore(service.subscribe, service.getSnapshot, service.getSnapshot);
}

/** El resumen de un nodo: solo vuelve a dibujar cuando cambian sus cuentas. */
export function useNodeIssueSummary(service: FlowValidationService, nodeId: NodeId): NodeIssueSummary {
  const getSummary = useCallback(() => service.getNodeSummary(nodeId), [service, nodeId]);
  return useSyncExternalStore(service.subscribe, getSummary, getSummary);
}
