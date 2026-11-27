import {
  isContentElement,
  processIdSchema,
  type CatalogIndex,
  type NodeCategory,
  type NodeId,
  type ProcessId,
  type StepStatus,
} from '@nodeinfinite/contracts';
import {
  createFlowValidator,
  deriveStepStatus,
  stepCategory,
  type FlowValidator,
} from '@nodeinfinite/flow-rules';

import type { UndoCoordinator } from '../../../shared/undo-coordinator';
import { processSteps, type FlowDocumentHandle, type FlowDocumentRegistry } from '../../flow-document';
import type { BoardStore } from '../model/board-store';

/** Lo que el tablero muestra de un paso (docs/12-vista-tecnica.md §9.9). */
export type StepBadgeInfo = {
  readonly status: StepStatus;
  /** Categoría del primer nodo vinculado: el ícono de «En construcción». Sin catálogo, no hay. */
  readonly category?: NodeCategory;
  readonly processId: ProcessId;
  readonly nodeIds: readonly NodeId[];
  readonly errorCount: number;
};

export type StepCoverage = { readonly inProgress: number; readonly steps: number };

/** La historia de deshacer que usa el tablero: por defecto la del store; en la vista negocio, el UndoCoordinator. */
export type BoardHistory = {
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  undo(): void;
  redo(): void;
  /** El «Deshacer» de un aviso: solo si lo último de la historia es de `targetId` y `isLatest` lo confirma. */
  undoIfLatest(targetId: string, isLatest: () => boolean): boolean;
};

/**
 * Lo que el tablero necesita de los flujos (§9.9). Identidad estable. Además del contrato, lleva qué elemento tiene
 * abierto el pedido de automatización: `requestAutomation` abre el popover y el tablero lo dibuja junto al elemento.
 */
export type BoardStepsApi = {
  readonly subscribe: (listener: () => void) => () => void;
  /** Misma referencia mientras no cambie; null = documentación o cargando. */
  getStatus(elementId: string): StepBadgeInfo | null;
  getCoverage(frameId: string): StepCoverage | null;
  convert(elementId: string): void;
  /** Abre el popover del pedido de automatización del elemento. */
  requestAutomation(elementId: string): void;
  getAutomationRequestTarget(): string | null;
  closeAutomationRequest(): void;
  showInTechnicalView(elementId: string): void;
  openProcessFlow(frameId: string): void;
};

export type BoardStepActions = {
  convert(elementId: string): void;
  showInTechnicalView(elementId: string): void;
  openProcessFlow(frameId: string): void;
};

type ScheduleFn = (callback: () => void, ms: number) => () => void;

const VALIDATION_DEBOUNCE_MS = 120;

const defaultSchedule: ScheduleFn = (callback, ms) => {
  const timer = setTimeout(callback, ms);
  return () => clearTimeout(timer);
};

type FrameEntry = {
  readonly processId: ProcessId;
  readonly handle: FlowDocumentHandle;
  readonly cleanups: (() => void)[];
  validator: FlowValidator | null;
  errorsByNode: ReadonlyMap<NodeId, number>;
  cancelValidation: (() => void) | null;
};

const NO_ERRORS: ReadonlyMap<NodeId, number> = new Map();

function sameNodeIds(a: readonly NodeId[], b: readonly NodeId[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

function sameInfo(previous: StepBadgeInfo | undefined, next: StepBadgeInfo): previous is StepBadgeInfo {
  return (
    previous !== undefined &&
    previous.status === next.status &&
    previous.category === next.category &&
    previous.processId === next.processId &&
    previous.errorCount === next.errorCount &&
    sameNodeIds(previous.nodeIds, next.nodeIds)
  );
}

function sameMap<K, V>(a: ReadonlyMap<K, V>, b: ReadonlyMap<K, V>): boolean {
  if (a.size !== b.size) return false;
  for (const [key, value] of a) if (b.get(key) !== value) return false;
  return true;
}

/**
 * El estado de cada paso del tablero, a partir del flujo de su proceso (docs/12-vista-tecnica.md §9.10).
 *
 * - `connect()` se suscribe al tablero. Por cada marco retiene su flujo en el registro y registra la historia
 *   «desde el tablero» de ese flujo en el UndoCoordinator: así `Ctrl+Z` en el tablero deshace una conversión. Los marcos
 *   que desaparecen se liberan.
 * - Recalcula al cambiar el tablero, un flujo, su carga o el catálogo; los errores de cada paso salen de una validación
 *   con espera (120 ms), que reutiliza el análisis de los nodos que no cambiaron.
 * - Mientras el flujo de un marco carga, sus pasos no tienen insignia (no parpadea).
 */
export class StepStatusStore {
  private readonly registry: FlowDocumentRegistry;
  private readonly boardStore: BoardStore;
  private readonly undo: UndoCoordinator;
  private readonly schedule: ScheduleFn;
  private readonly debounceMs: number;
  private catalog: CatalogIndex | null;
  private actions: BoardStepActions | null = null;
  private readonly entries = new Map<string, FrameEntry>();
  private readonly listeners = new Set<() => void>();
  private disconnectBoard: (() => void) | null = null;

  private statuses: ReadonlyMap<string, StepBadgeInfo> = new Map();
  private coverage: ReadonlyMap<string, StepCoverage> = new Map();
  private nodeCounts: ReadonlyMap<string, number> = new Map();
  private requestTarget: string | null = null;
  private revision = 0;

  constructor(options: {
    registry: FlowDocumentRegistry;
    boardStore: BoardStore;
    undo: UndoCoordinator;
    getCatalog: () => CatalogIndex | null;
    debounceMs?: number;
    schedule?: ScheduleFn;
  }) {
    this.registry = options.registry;
    this.boardStore = options.boardStore;
    this.undo = options.undo;
    this.catalog = options.getCatalog();
    this.debounceMs = options.debounceMs ?? VALIDATION_DEBOUNCE_MS;
    this.schedule = options.schedule ?? defaultSchedule;
  }

  readonly api: BoardStepsApi = {
    subscribe: (listener) => this.subscribe(listener),
    getStatus: (elementId) => this.statuses.get(elementId) ?? null,
    getCoverage: (frameId) => this.coverage.get(frameId) ?? null,
    convert: (elementId) => this.actions?.convert(elementId),
    requestAutomation: (elementId) => {
      if (this.requestTarget === elementId) return;
      this.requestTarget = elementId;
      this.emit();
    },
    getAutomationRequestTarget: () => this.requestTarget,
    closeAutomationRequest: () => {
      if (this.requestTarget === null) return;
      this.requestTarget = null;
      this.emit();
    },
    showInTechnicalView: (elementId) => this.actions?.showInTechnicalView(elementId),
    openProcessFlow: (frameId) => this.actions?.openProcessFlow(frameId),
  };

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Sube con cada cambio que se notifica: sirve como snapshot de useSyncExternalStore. */
  readonly getRevision = (): number => this.revision;

  /** Nodos del flujo de un proceso; null si el marco no está o su flujo todavía carga. */
  getNodeCount(processId: string): number | null {
    return this.nodeCounts.get(processId) ?? null;
  }

  setActions(actions: BoardStepActions): void {
    this.actions = actions;
  }

  setCatalog(catalog: CatalogIndex | null): void {
    if (catalog === this.catalog) return;
    this.catalog = catalog;
    for (const entry of this.entries.values()) {
      entry.validator = null;
      this.validateLater(entry);
    }
    this.recompute();
  }

  /** Se suscribe al tablero; por cada marco retiene su flujo, registra su undoTarget('board') y recalcula. */
  connect(): () => void {
    if (this.disconnectBoard) return () => {};
    const unsubscribe = this.boardStore.subscribe(() => this.syncFrames());
    this.disconnectBoard = unsubscribe;
    this.syncFrames();
    return () => {
      if (this.disconnectBoard !== unsubscribe) return;
      unsubscribe();
      this.disconnectBoard = null;
      for (const entry of this.entries.values()) this.closeEntry(entry);
      this.entries.clear();
      this.recompute();
    };
  }

  // ---------- Internos ----------

  private syncFrames(): void {
    const frameIds = new Set<ProcessId>();
    for (const element of this.boardStore.getSnapshot().elements) {
      if (element.kind !== 'frame') continue;
      const parsed = processIdSchema.safeParse(element.id);
      if (parsed.success) frameIds.add(parsed.data);
    }
    for (const [id, entry] of this.entries) {
      if (frameIds.has(entry.processId)) continue;
      this.closeEntry(entry);
      this.entries.delete(id);
    }
    for (const processId of frameIds) {
      if (!this.entries.has(processId)) this.entries.set(processId, this.openEntry(processId));
    }
    if (this.requestTarget !== null && !this.boardStore.getElement(this.requestTarget))
      this.requestTarget = null;
    this.recompute();
  }

  private openEntry(processId: ProcessId): FrameEntry {
    const handle = this.registry.get(processId);
    const entry: FrameEntry = {
      processId,
      handle,
      cleanups: [],
      validator: null,
      errorsByNode: NO_ERRORS,
      cancelValidation: null,
    };
    const onFlowChange = () => {
      this.validateLater(entry);
      this.recompute();
    };
    entry.cleanups.push(
      this.registry.retain(processId),
      this.undo.register(handle.store.undoTarget('board')),
      handle.store.subscribe(onFlowChange),
      handle.subscribeStatus(onFlowChange),
    );
    this.validateLater(entry);
    return entry;
  }

  private closeEntry(entry: FrameEntry): void {
    entry.cancelValidation?.();
    entry.cancelValidation = null;
    for (const cleanup of entry.cleanups.splice(0)) cleanup();
  }

  private validateLater(entry: FrameEntry): void {
    entry.cancelValidation?.();
    entry.cancelValidation = this.schedule(() => {
      entry.cancelValidation = null;
      entry.errorsByNode = this.countErrors(entry);
      this.recompute();
    }, this.debounceMs);
  }

  private countErrors(entry: FrameEntry): ReadonlyMap<NodeId, number> {
    const catalog = this.catalog;
    if (catalog === null || entry.handle.getStatus() === 'loading') return NO_ERRORS;
    entry.validator ??= createFlowValidator({ catalog, mode: 'draft' });
    const snapshot = entry.handle.store.getSnapshot();
    const result = entry.validator.validate(snapshot.definition, { ignoredEntries: snapshot.ignoredEntries });
    const counts = new Map<NodeId, number>();
    for (const [nodeId, diagnostics] of result.byNodeId) {
      const errors = diagnostics.filter((diagnostic) => diagnostic.severity === 'error').length;
      if (errors > 0) counts.set(nodeId, errors);
    }
    return counts;
  }

  private recompute(): void {
    const board = this.boardStore.getSnapshot();
    const catalog = this.catalog;
    const statuses = new Map<string, StepBadgeInfo>();
    const coverage = new Map<string, StepCoverage>();
    const nodeCounts = new Map<string, number>();

    for (const entry of this.entries.values()) {
      if (entry.handle.getStatus() === 'loading') continue;
      const flow = entry.handle.store.getSnapshot();
      nodeCounts.set(entry.processId, flow.definition.nodes.length);
      const bound = new Set<string>();

      for (const element of board.elements) {
        if (!isContentElement(element) || element.frameId !== entry.processId) continue;
        const binding = flow.bindingByElementId.get(element.id);
        if (binding) bound.add(element.id);
        const status = deriveStepStatus({
          binding,
          automationRequest: element.automationRequest,
          activeNodeIds: null,
        });
        if (status === 'documentation') continue;
        const nodeIds = binding?.nodeIds ?? [];
        const category = binding && catalog ? stepCategory(binding, flow.nodesById, catalog) : undefined;
        const info: StepBadgeInfo = {
          status,
          ...(category !== undefined && { category }),
          processId: entry.processId,
          nodeIds,
          errorCount: nodeIds.reduce((sum, nodeId) => sum + (entry.errorsByNode.get(nodeId) ?? 0), 0),
        };
        const previous = this.statuses.get(element.id);
        statuses.set(element.id, sameInfo(previous, info) ? previous : info);
      }

      const steps = processSteps(board, entry.processId, bound);
      const next: StepCoverage = {
        inProgress: steps.filter((step) => bound.has(step.id)).length,
        steps: steps.length,
      };
      const previous = this.coverage.get(entry.processId);
      coverage.set(
        entry.processId,
        previous?.inProgress === next.inProgress && previous.steps === next.steps ? previous : next,
      );
    }

    if (
      sameMap(statuses, this.statuses) &&
      sameMap(coverage, this.coverage) &&
      sameMap(nodeCounts, this.nodeCounts)
    )
      return;
    this.statuses = statuses;
    this.coverage = coverage;
    this.nodeCounts = nodeCounts;
    this.emit();
  }

  private emit(): void {
    this.revision += 1;
    for (const listener of this.listeners) listener();
  }
}
