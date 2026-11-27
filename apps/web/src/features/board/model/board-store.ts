import {
  MAX_AUTOMATION_NOTE_LENGTH,
  MAX_ELEMENT_TEXT_LENGTH,
  MAX_FRAME_TITLE_LENGTH,
  boardElementSchema,
  connectorSchema,
  isFrame,
  type AutomationRequest,
  type BoardElement,
  type Connector,
  type ElementSide,
  type StickyColor,
} from '@nodeinfinite/contracts';
import * as Y from 'yjs';

import { newId, type IdGenerator } from '../../../shared/ids';
import { undoManagerTarget, type UndoTarget } from '../../../shared/undo';

/** Origen de los cambios de este usuario. Solo estos entran en deshacer/rehacer (no la carga desde disco). */
export const LOCAL_ORIGIN = 'nodeinfinite:local-edit';

/** El id de la historia del tablero en el UndoCoordinator. */
export const BOARD_UNDO_TARGET_ID = 'board';

/** Un paso de la historia del tablero: lo guarda un aviso con «Deshacer» para no deshacer otra cosa. Opaco. */
export type BoardHistoryStep = { readonly item: unknown };

export type BoardSnapshot = {
  /** Marcos primero: el lienzo necesita a los padres antes que a sus hijos. */
  readonly elements: readonly BoardElement[];
  readonly elementsById: ReadonlyMap<string, BoardElement>;
  readonly connectors: readonly Connector[];
  readonly canUndo: boolean;
  readonly canRedo: boolean;
};

export type GeometryUpdate = {
  id: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  /** Marco que lo contiene después del cambio; `null` si queda suelto en el lienzo. */
  frameId: string | null;
};

export type NewConnector = {
  from: string;
  to: string;
  fromSide?: ElementSide;
  toSide?: ElementSide;
};

export type RemoveRequest = {
  elementIds?: readonly string[];
  connectorIds?: readonly string[];
};

/**
 * El documento del lienzo. Es la única puerta para leerlo y cambiarlo: la librería de dibujo
 * solo lo muestra (ADR-0007). Vive en un documento Yjs para poder sumar colaboración en tiempo
 * real conectándolo a un servidor, sin cambiar esta API (ADR-0006).
 */
export class BoardStore {
  readonly doc: Y.Doc;
  private readonly generateId: IdGenerator;
  private readonly now: () => Date;
  private readonly elements: Y.Map<unknown>;
  private readonly connectors: Y.Map<unknown>;
  private readonly undoManager: Y.UndoManager;
  private readonly listeners = new Set<() => void>();
  private snapshot: BoardSnapshot;

  constructor(options: { doc?: Y.Doc; generateId?: IdGenerator; now?: () => Date } = {}) {
    this.doc = options.doc ?? new Y.Doc();
    this.generateId = options.generateId ?? newId;
    this.now = options.now ?? (() => new Date());
    this.elements = this.doc.getMap('elements');
    this.connectors = this.doc.getMap('connectors');
    this.undoManager = new Y.UndoManager([this.elements, this.connectors], {
      trackedOrigins: new Set([LOCAL_ORIGIN]),
      captureTimeout: 0,
    });
    this.snapshot = this.buildSnapshot();

    const refresh = () => this.refresh();
    this.elements.observe(refresh);
    this.connectors.observe(refresh);
    this.undoManager.on('stack-item-added', refresh);
    this.undoManager.on('stack-item-popped', refresh);
    this.undoManager.on('stack-cleared', refresh);
  }

  // ---------- Lectura (compatible con useSyncExternalStore) ----------

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSnapshot = (): BoardSnapshot => this.snapshot;

  getElement(id: string): BoardElement | undefined {
    return this.snapshot.elementsById.get(id);
  }

  // ---------- Escritura ----------

  addElements(elements: readonly BoardElement[], connectors: readonly NewConnector[] = []): void {
    this.mutate(() => {
      for (const element of elements) {
        this.elements.set(element.id, boardElementSchema.parse(element));
      }
      for (const connector of connectors) {
        this.insertConnector(connector);
      }
    });
  }

  /** Cambia el texto de un elemento; en un marco, su nombre. Un texto suelto que queda vacío se elimina. */
  setElementText(id: string, text: string): void {
    const element = this.getElement(id);
    if (!element) return;

    if (element.kind === 'frame') {
      this.replace({ ...element, title: text.trim().slice(0, MAX_FRAME_TITLE_LENGTH) });
      return;
    }
    if (element.kind === 'text' && text.trim().length === 0) {
      this.remove({ elementIds: [id] });
      return;
    }
    this.replace({ ...element, text: text.slice(0, MAX_ELEMENT_TEXT_LENGTH) });
  }

  setStickyColor(id: string, color: StickyColor): void {
    const element = this.getElement(id);
    if (element?.kind !== 'sticky' || element.color === color) return;
    this.replace({ ...element, color });
  }

  applyGeometry(updates: readonly GeometryUpdate[]): void {
    if (updates.length === 0) return;
    this.mutate(() => {
      for (const update of updates) {
        const element = this.getElement(update.id);
        if (!element) continue;
        const geometry = {
          x: update.x,
          y: update.y,
          width: update.width ?? element.geometry.width,
          height: update.height ?? element.geometry.height,
        };
        if (element.kind === 'frame') {
          this.elements.set(element.id, boardElementSchema.parse({ ...element, geometry }));
          continue;
        }
        const { frameId: _previousFrame, ...rest } = element;
        const next = update.frameId ? { ...rest, geometry, frameId: update.frameId } : { ...rest, geometry };
        this.elements.set(element.id, boardElementSchema.parse(next));
      }
    });
  }

  /**
   * Elimina elementos y conectores. Borrar un marco borra también lo que contiene, y borrar
   * un elemento borra sus conectores. Devuelve cuántos elementos se eliminaron.
   */
  remove(request: RemoveRequest): number {
    const elementIds = new Set(request.elementIds ?? []);
    for (const element of this.snapshot.elements) {
      if (element.kind !== 'frame' && element.frameId && elementIds.has(element.frameId)) {
        elementIds.add(element.id);
      }
    }
    const removedElements = [...elementIds].filter((id) => this.elements.has(id));

    const connectorIds = new Set(request.connectorIds ?? []);
    for (const connector of this.snapshot.connectors) {
      if (elementIds.has(connector.from) || elementIds.has(connector.to)) connectorIds.add(connector.id);
    }
    const removedConnectors = [...connectorIds].filter((id) => this.connectors.has(id));

    if (removedElements.length === 0 && removedConnectors.length === 0) return 0;

    this.mutate(() => {
      for (const id of removedElements) this.elements.delete(id);
      for (const id of removedConnectors) this.connectors.delete(id);
    });
    return removedElements.length;
  }

  /** Crea un conector. Devuelve su id, o `null` si no corresponde (mismo elemento, repetido, inexistente). */
  addConnector(connector: NewConnector): string | null {
    let createdId: string | null = null;
    this.mutate(() => {
      createdId = this.insertConnector(connector);
    });
    return createdId;
  }

  /**
   * Pide que un paso se automatice (doc 05). Solo elementos de contenido dentro de un marco. La nota se guarda sin
   * espacios de los bordes y hasta 500 caracteres; vacía, no se guarda. Devuelve false si no corresponde.
   */
  requestAutomation(elementId: string, note?: string): boolean {
    const element = this.getElement(elementId);
    if (!element || element.kind === 'frame' || !element.frameId) return false;
    const trimmed = note?.trim().slice(0, MAX_AUTOMATION_NOTE_LENGTH) ?? '';
    const request: AutomationRequest = {
      requestedAt: this.now().toISOString(),
      ...(trimmed ? { note: trimmed } : {}),
    };
    this.replace({ ...element, automationRequest: request });
    return true;
  }

  /** Quita el pedido de automatización. Devuelve false si el elemento no tenía uno. */
  cancelAutomationRequest(elementId: string): boolean {
    const element = this.getElement(elementId);
    if (!element || element.kind === 'frame' || !element.automationRequest) return false;
    const { automationRequest: _removed, ...rest } = element;
    this.replace(rest);
    return true;
  }

  undo(): void {
    this.undoManager.undo();
  }

  redo(): void {
    this.undoManager.redo();
  }

  /** El último paso de la historia: llamarlo justo después de la acción que muestra el aviso. */
  latestStep(): BoardHistoryStep | null {
    const item: unknown = this.undoManager.undoStack.at(-1);
    return item === undefined ? null : { item };
  }

  /** False si después hubo otros cambios en el tablero, o si el paso ya se deshizo. */
  isLatestStep(step: BoardHistoryStep | null): boolean {
    return step !== null && this.undoManager.undoStack.at(-1) === step.item;
  }

  /** El «Deshacer» de un aviso sin coordinador: deshace el paso solo si sigue siendo el último. */
  undoStep(step: BoardHistoryStep | null): boolean {
    if (!this.isLatestStep(step)) return false;
    this.undoManager.undo();
    return true;
  }

  /** Adaptador para el UndoCoordinator de la vista negocio. Emite 'added' solo con acciones nuevas del usuario. */
  undoTarget(): UndoTarget {
    return undoManagerTarget({ id: BOARD_UNDO_TARGET_ID, manager: this.undoManager });
  }

  /** Olvida la historia de deshacer: por ejemplo, después de cargar el documento desde el disco. */
  clearHistory(): void {
    this.undoManager.clear();
  }

  // ---------- Internos ----------

  private mutate(change: () => void): void {
    this.doc.transact(change, LOCAL_ORIGIN);
  }

  private replace(element: BoardElement): void {
    this.mutate(() => this.elements.set(element.id, boardElementSchema.parse(element)));
  }

  private insertConnector(connector: NewConnector): string | null {
    if (connector.from === connector.to) return null;
    if (!this.elements.has(connector.from) || !this.elements.has(connector.to)) return null;
    const duplicated = [...this.connectors.values()].some((value) => {
      const parsed = connectorSchema.safeParse(value);
      return parsed.success && parsed.data.from === connector.from && parsed.data.to === connector.to;
    });
    if (duplicated) return null;

    const id = this.generateId();
    this.connectors.set(id, connectorSchema.parse({ id, ...connector }));
    return id;
  }

  private refresh(): void {
    this.snapshot = this.buildSnapshot();
    for (const listener of this.listeners) listener();
  }

  /** Lo leído del documento es una entrada externa (disco, otros usuarios): se valida antes de usarse. */
  private buildSnapshot(): BoardSnapshot {
    const frames: BoardElement[] = [];
    const content: BoardElement[] = [];
    for (const value of this.elements.values()) {
      const parsed = boardElementSchema.safeParse(value);
      if (!parsed.success) continue;
      (isFrame(parsed.data) ? frames : content).push(parsed.data);
    }

    const frameIds = new Set(frames.map((frame) => frame.id));
    const normalizedContent = content.map((element) => {
      if (element.kind === 'frame' || !element.frameId || frameIds.has(element.frameId)) return element;
      const { frameId: _orphanFrame, ...rest } = element;
      return rest;
    });

    const elements = [...frames, ...normalizedContent];
    const elementsById = new Map(elements.map((element) => [element.id, element]));

    const connectors: Connector[] = [];
    for (const value of this.connectors.values()) {
      const parsed = connectorSchema.safeParse(value);
      if (parsed.success && elementsById.has(parsed.data.from) && elementsById.has(parsed.data.to)) {
        connectors.push(parsed.data);
      }
    }

    return {
      elements,
      elementsById,
      connectors,
      canUndo: this.undoManager.canUndo(),
      canRedo: this.undoManager.canRedo(),
    };
  }
}
