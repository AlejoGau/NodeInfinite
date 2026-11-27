import {
  FLOW_SCHEMA_VERSION,
  MAIN_PORT,
  MAX_BINDING_NODES,
  MAX_FLOW_EDGES,
  MAX_FLOW_NODES,
  MAX_NODE_KEY_LENGTH,
  MAX_NODE_LABEL_LENGTH,
  MAX_NODE_PARAMETERS_JSON_LENGTH,
  bindingIdSchema,
  bindingSchema,
  edgeIdSchema,
  err,
  flowNodeSchema,
  flowPositionSchema,
  jsonValueSchema,
  nodePolicySchema,
  ok,
  portRefSchema,
  type Binding,
  type BindingId,
  type EdgeId,
  type FlowDefinition,
  type FlowEdge,
  type FlowNode,
  type FlowPosition,
  type FlowSettings,
  type JsonValue,
  type NodeId,
  type NodePolicy,
  type PortRef,
  type ProcessId,
  type Result,
} from '@nodeinfinite/contracts';
import {
  ensureMeta,
  getFlowRoots,
  getNodeMap,
  readBinding,
  readEdge,
  readMeta,
  readNode,
  readSettings,
  setNodeField,
  setNodeParameter,
  writeBinding,
  writeEdge,
  writeNode,
  type FlowRoots,
} from '@nodeinfinite/flow-document';
import * as Y from 'yjs';

import { newId, type IdGenerator } from '../../shared/ids';
import { undoManagerTarget, type UndoTarget } from '../../shared/undo';

export const FLOW_EDITOR_ORIGIN = 'nodeinfinite:flow-editor';
export const BOARD_ACTION_ORIGIN = 'nodeinfinite:board-action';
export const SYSTEM_ORIGIN = 'nodeinfinite:system';

/** Desde qué vista se hizo un cambio: cada una tiene su historia de deshacer (D7). */
export type EditSurface = 'flowEditor' | 'board';
export type NewNode = Omit<FlowNode, 'id'>;

export type FlowWriteError =
  | { readonly code: 'READ_ONLY' }
  | { readonly code: 'NODE_NOT_FOUND'; readonly nodeId: NodeId }
  | { readonly code: 'KEY_TAKEN'; readonly key: string }
  | { readonly code: 'EDGE_SELF' }
  | { readonly code: 'EDGE_DUPLICATE' }
  | { readonly code: 'ELEMENT_ALREADY_BOUND'; readonly elementId: string }
  | { readonly code: 'NODE_ALREADY_BOUND'; readonly nodeId: NodeId }
  | { readonly code: 'LIMIT_EXCEEDED'; readonly limit: 'nodes' | 'edges' | 'parameters' | 'bindingNodes' }
  | { readonly code: 'INVALID_NODE' };

type HistoryState = { readonly canUndo: boolean; readonly canRedo: boolean };

export type FlowSnapshot = {
  readonly processId: ProcessId;
  readonly readOnly: boolean;
  /** Sube con cada cambio; sirve para memos. */
  readonly revision: number;
  /** Los nodos que no cambiaron conservan su identidad entre snapshots. */
  readonly definition: FlowDefinition;
  readonly nodesById: ReadonlyMap<NodeId, FlowNode>;
  /** Si una clave está repetida, el nodo de id menor. */
  readonly nodeIdByKey: ReadonlyMap<string, NodeId>;
  readonly edgesById: ReadonlyMap<EdgeId, FlowEdge>;
  readonly bindingByElementId: ReadonlyMap<string, Binding>;
  /** Si un nodo está en dos vínculos, el de elementId menor (validateFlow lo informa). */
  readonly bindingByNodeId: ReadonlyMap<NodeId, Binding>;
  readonly ignoredEntries: number;
  readonly history: Readonly<Record<EditSurface, HistoryState>>;
};

/**
 * Qué clase de id pide el store. Un IdGenerator común lo ignora; los tests lo usan para dar ids legibles
 * (n1, e1, b1…).
 */
export type FlowIdKind = 'node' | 'edge' | 'binding';

type StackItem = Y.UndoManager['undoStack'][number];

/**
 * El paso de historia que dejó una acción (latestStep), para el «Deshacer» de su aviso: solo se deshace mientras sigue
 * siendo el último de su superficie. Opaco para quien lo guarda.
 */
export type HistoryStep = { readonly surface: EditSurface; readonly item: StackItem };

type WriteResult<T> = Result<T, FlowWriteError>;

const ORIGIN_BY_SURFACE: Readonly<Record<EditSurface, string>> = {
  flowEditor: FLOW_EDITOR_ORIGIN,
  board: BOARD_ACTION_ORIGIN,
};
const CAPTURE_TIMEOUT_MS = 600;
/**
 * Y.UndoManager suma una transacción al último paso si `now - lastChange < captureTimeout`. Con este valor la cuenta da
 * negativa y la suma pasa sin depender del reloj; extendStep lo vuelve a 0 (stopCapturing) al terminar.
 */
const MERGE_WITH_LAST_STEP = Number.MAX_SAFE_INTEGER;
const SETTINGS_FIELDS = ['errorProcessId', 'maxConcurrentExecutions'] as const;
const elementIdSchema = bindingSchema.shape.elementId;
const parameterNameSchema = flowNodeSchema.shape.parameters.keyType;

/** Por unidades UTF-16, igual que @nodeinfinite/flow-document: el mismo orden en todos los clientes. */
function compareText(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

/**
 * Yjs decide cómo guardar un valor por `value.constructor`: un objeto con una clave propia `constructor` no se puede
 * guardar como valor de un Y.Map (lanza "Unexpected content type"). Se rechaza antes de escribir.
 */
function isStorableTopLevelValue(value: unknown): boolean {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return true;
  return !Object.hasOwn(value, 'constructor');
}

function parametersFit(parameters: Readonly<Record<string, JsonValue>>): boolean {
  return JSON.stringify(parameters).length <= MAX_NODE_PARAMETERS_JSON_LENGTH;
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Entradas de un mapa del documento ya leídas: `null` es una entrada que no cumple la forma (se cuenta). */
type EntryCache<T> = Map<string, { readonly value: T | null; readonly ignored: number }>;

/**
 * El documento del flujo de un proceso. Es la única puerta para leerlo y cambiarlo (docs/12-vista-tecnica.md §9.1):
 * lee y escribe solo con @nodeinfinite/flow-document, valida todo lo leído y lleva dos historias de deshacer, la del
 * editor técnico y la de lo hecho desde el tablero.
 */
export class FlowStore {
  readonly processId: ProcessId;
  readonly doc: Y.Doc;

  private readonly roots: FlowRoots;
  private readonly generateId: (kind: FlowIdKind) => string;
  private readonly managers: Readonly<Record<EditSurface, Y.UndoManager>>;
  private readonly listeners = new Set<() => void>();
  private readonly cleanups: (() => void)[] = [];

  private readonly nodeCache: EntryCache<FlowNode> = new Map();
  private readonly edgeCache: EntryCache<FlowEdge> = new Map();
  private readonly bindingCache: EntryCache<Binding> = new Map();
  private readonly dirtyNodes = new Set<string>();
  private readonly dirtyEdges = new Set<string>();
  private readonly dirtyBindings = new Set<string>();
  private settingsDirty = true;
  private metaDirty = true;
  private settings: { readonly value: FlowSettings; readonly ignored: number } = { value: {}, ignored: 0 };
  private meta: { readonly readOnly: boolean; readonly ignored: number } = { readOnly: false, ignored: 0 };

  /** Último campo escrito por setParameter/setNodeLabel: escribir otra vez en el mismo es el mismo paso. */
  private lastFieldKey: string | null = null;
  /** Superficie cuyos cambios se suman al último paso (extendStep), en vez de abrir uno nuevo. */
  private extendingSurface: EditSurface | null = null;
  private snapshot: FlowSnapshot;
  private destroyed = false;

  constructor(options: { processId: ProcessId; doc?: Y.Doc; generateId?: IdGenerator }) {
    this.processId = options.processId;
    this.doc = options.doc ?? new Y.Doc();
    this.generateId = options.generateId ?? newId;
    this.roots = getFlowRoots(this.doc);

    const scope = [this.roots.nodes, this.roots.edges, this.roots.bindings, this.roots.settings];
    this.managers = {
      flowEditor: new Y.UndoManager(scope, {
        trackedOrigins: new Set([FLOW_EDITOR_ORIGIN]),
        captureTimeout: CAPTURE_TIMEOUT_MS,
      }),
      board: new Y.UndoManager(scope, {
        trackedOrigins: new Set([BOARD_ACTION_ORIGIN]),
        captureTimeout: CAPTURE_TIMEOUT_MS,
      }),
    };

    for (const key of this.roots.nodes.keys()) this.dirtyNodes.add(key);
    for (const key of this.roots.edges.keys()) this.dirtyEdges.add(key);
    for (const key of this.roots.bindings.keys()) this.dirtyBindings.add(key);
    this.snapshot = this.buildSnapshot(null);
    this.observe();
  }

  // ---------- Lectura (useSyncExternalStore) ----------

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSnapshot = (): FlowSnapshot => this.snapshot;

  getNode(id: NodeId): FlowNode | undefined {
    return this.snapshot.nodesById.get(id);
  }

  /** Después de cargar desde el disco: escribe meta si falta (SYSTEM_ORIGIN) y limpia las historias. */
  initialize(): void {
    if (!this.snapshot.readOnly)
      this.doc.transact(() => ensureMeta(this.roots, this.processId), SYSTEM_ORIGIN);
    this.clearHistory();
  }

  // ---------- Escritura del editor técnico (FLOW_EDITOR_ORIGIN) ----------

  /** Crea el nodo y, si viene connectFrom, la conexión hacia targetPort (por defecto "main"), en una transacción. */
  addNode(
    node: NewNode,
    options?: { connectFrom?: PortRef; targetPort?: string },
  ): WriteResult<{ nodeId: NodeId; edgeId: EdgeId | null }> {
    const created = this.prepareNode(node);
    if (!created.ok) return created;
    const nodeId = created.value.id;

    let edge: FlowEdge | null = null;
    if (options?.connectFrom) {
      const source = options.connectFrom;
      if (!this.snapshot.nodesById.has(source.nodeId))
        return err({ code: 'NODE_NOT_FOUND', nodeId: source.nodeId });
      const prepared = this.prepareEdge(source, { nodeId, port: options.targetPort ?? MAIN_PORT });
      if (!prepared.ok) return prepared;
      edge = prepared.value;
    }

    this.transact('flowEditor', true, () => {
      writeNode(this.roots, created.value);
      if (edge) writeEdge(this.roots, edge);
    });
    return ok({ nodeId, edgeId: edge?.id ?? null });
  }

  moveNodes(moves: readonly { id: NodeId; position: FlowPosition }[]): void {
    if (this.snapshot.readOnly) return;
    const valid = moves.flatMap((move) => {
      const nodeMap = this.snapshot.nodesById.has(move.id) ? getNodeMap(this.roots, move.id) : undefined;
      const position = flowPositionSchema.safeParse(move.position);
      return nodeMap && position.success ? [{ nodeMap, position: position.data }] : [];
    });
    if (valid.length === 0) return;
    this.transact('flowEditor', true, () => {
      for (const { nodeMap, position } of valid) setNodeField(nodeMap, 'position', position);
    });
  }

  /** Recorta a MAX_NODE_LABEL_LENGTH. Escribir varias veces seguidas el mismo label es un solo paso de deshacer. */
  setNodeLabel(id: NodeId, label: string): WriteResult<void> {
    const target = this.editableNode(id);
    if (!target.ok) return target;
    const next = label.slice(0, MAX_NODE_LABEL_LENGTH);
    if (target.value.node.label === next) return ok(undefined);
    this.transactField(`label:${id}`, () => setNodeField(target.value.nodeMap, 'label', next));
    return ok(undefined);
  }

  /**
   * `undefined` borra el parámetro. pruneOutputPorts borra, en la misma transacción, las conexiones que salen de esos
   * puertos. Escribir varias veces seguidas el mismo parámetro es un solo paso de deshacer.
   */
  setParameter(
    id: NodeId,
    name: string,
    value: JsonValue | undefined,
    options?: { pruneOutputPorts?: readonly string[] },
  ): WriteResult<{ prunedEdges: number }> {
    const target = this.editableNode(id);
    if (!target.ok) return target;
    if (!parameterNameSchema.safeParse(name).success) return err({ code: 'INVALID_NODE' });

    const { node, nodeMap } = target.value;
    let nextValue: JsonValue | undefined;
    if (value !== undefined) {
      const parsed = this.parseParameterValue(value);
      if (!parsed.ok) return parsed;
      nextValue = parsed.value;
      if (!parametersFit({ ...node.parameters, [name]: nextValue })) {
        return err({ code: 'LIMIT_EXCEEDED', limit: 'parameters' });
      }
    }

    const pruned = this.edgesFromPorts(id, options?.pruneOutputPorts ?? []);
    const unchanged = Object.hasOwn(node.parameters, name)
      ? nextValue !== undefined && sameJson(node.parameters[name], nextValue)
      : nextValue === undefined;
    if (unchanged && pruned.length === 0) return ok({ prunedEdges: 0 });

    const write = () => {
      setNodeParameter(nodeMap, name, nextValue);
      for (const edgeId of pruned) this.roots.edges.delete(edgeId);
    };
    // Quitar conexiones es un cambio estructural: es su propio paso de deshacer.
    if (pruned.length > 0) this.transact('flowEditor', true, write);
    else this.transactField(`parameter:${id}:${name}`, write);
    return ok({ prunedEdges: pruned.length });
  }

  setPolicy(
    id: NodeId,
    policy: NodePolicy | undefined,
    options?: { pruneOutputPorts?: readonly string[] },
  ): WriteResult<{ prunedEdges: number }> {
    const target = this.editableNode(id);
    if (!target.ok) return target;
    let nextPolicy: NodePolicy | undefined;
    if (policy !== undefined) {
      const parsed = nodePolicySchema.safeParse(policy);
      if (!parsed.success) return err({ code: 'INVALID_NODE' });
      nextPolicy = parsed.data;
    }
    const pruned = this.edgesFromPorts(id, options?.pruneOutputPorts ?? []);
    this.transact('flowEditor', true, () => {
      setNodeField(target.value.nodeMap, 'policy', nextPolicy);
      for (const edgeId of pruned) this.roots.edges.delete(edgeId);
    });
    return ok({ prunedEdges: pruned.length });
  }

  setDisabled(id: NodeId, disabled: boolean): WriteResult<void> {
    const target = this.editableNode(id);
    if (!target.ok) return target;
    if ((target.value.node.disabled ?? false) === disabled) return ok(undefined);
    this.transact('flowEditor', true, () =>
      setNodeField(target.value.nodeMap, 'disabled', disabled ? true : undefined),
    );
    return ok(undefined);
  }

  /** Aplica un KeyRenamePlan de flow-rules: clave y parámetros en una sola transacción (un paso de deshacer). */
  applyNodeKeyRename(change: {
    nodeId: NodeId;
    newKey: string;
    parameterUpdates: readonly { nodeId: NodeId; name: string; value: JsonValue }[];
  }): WriteResult<void> {
    const target = this.editableNode(change.nodeId);
    if (!target.ok) return target;
    if (change.newKey.length > MAX_NODE_KEY_LENGTH) return err({ code: 'INVALID_NODE' });
    const taken = this.snapshot.definition.nodes.some(
      (node) => node.id !== change.nodeId && change.newKey !== '' && node.key === change.newKey,
    );
    if (taken) return err({ code: 'KEY_TAKEN', key: change.newKey });

    const updates = new Map<NodeId, { nodeMap: Y.Map<unknown>; parameters: Record<string, JsonValue> }>();
    for (const update of change.parameterUpdates) {
      const owner = this.editableNode(update.nodeId);
      if (!owner.ok) return owner;
      if (!parameterNameSchema.safeParse(update.name).success) return err({ code: 'INVALID_NODE' });
      const parsed = this.parseParameterValue(update.value);
      if (!parsed.ok) return parsed;
      const entry = updates.get(update.nodeId) ?? { nodeMap: owner.value.nodeMap, parameters: {} };
      entry.parameters[update.name] = parsed.value;
      updates.set(update.nodeId, entry);
    }
    for (const [nodeId, entry] of updates) {
      const current = this.snapshot.nodesById.get(nodeId)?.parameters ?? {};
      if (!parametersFit({ ...current, ...entry.parameters })) {
        return err({ code: 'LIMIT_EXCEEDED', limit: 'parameters' });
      }
    }

    this.transact('flowEditor', true, () => {
      setNodeField(target.value.nodeMap, 'key', change.newKey);
      for (const { nodeMap, parameters } of updates.values()) {
        for (const [name, value] of Object.entries(parameters)) setNodeParameter(nodeMap, name, value);
      }
    });
    return ok(undefined);
  }

  removeEdges(ids: readonly EdgeId[]): number {
    if (this.snapshot.readOnly) return 0;
    const existing = [...new Set(ids)].filter((id) => this.roots.edges.has(id));
    if (existing.length === 0) return 0;
    this.transact('flowEditor', true, () => {
      for (const id of existing) this.roots.edges.delete(id);
    });
    return existing.length;
  }

  /** Con sus conexiones; saca los nodos de su vínculo y borra los vínculos que quedan vacíos. */
  removeNodes(ids: readonly NodeId[]): {
    removedNodes: number;
    removedEdges: number;
    unboundElementIds: readonly string[];
  } {
    const empty = { removedNodes: 0, removedEdges: 0, unboundElementIds: [] };
    if (this.snapshot.readOnly) return empty;
    const removed = new Set(ids.filter((id) => this.roots.nodes.has(id)));
    if (removed.size === 0) return empty;

    const edges = this.snapshot.definition.edges
      .filter((edge) => removed.has(edge.source.nodeId) || removed.has(edge.target.nodeId))
      .map((edge) => edge.id);
    const shrunk: Binding[] = [];
    const unboundElementIds: string[] = [];
    for (const binding of this.snapshot.definition.bindings) {
      const nodeIds = binding.nodeIds.filter((nodeId) => !removed.has(nodeId));
      if (nodeIds.length === binding.nodeIds.length) continue;
      if (nodeIds.length === 0) unboundElementIds.push(binding.elementId);
      else shrunk.push({ ...binding, nodeIds });
    }

    this.transact('flowEditor', true, () => {
      for (const id of removed) this.roots.nodes.delete(id);
      for (const id of edges) this.roots.edges.delete(id);
      for (const binding of shrunk) writeBinding(this.roots, binding);
      for (const elementId of unboundElementIds) this.roots.bindings.delete(elementId);
    });
    return { removedNodes: removed.size, removedEdges: edges.length, unboundElementIds };
  }

  // ---------- Escritura con superficie explícita (también desde el tablero) ----------

  /** Invariantes estructurales: los dos nodos existen, no es un lazo, no está repetida. Los ciclos los revisa quien llama. */
  connect(source: PortRef, target: PortRef, surface: EditSurface = 'flowEditor'): WriteResult<EdgeId> {
    if (this.snapshot.readOnly) return err({ code: 'READ_ONLY' });
    for (const end of [source, target]) {
      if (!this.snapshot.nodesById.has(end.nodeId))
        return err({ code: 'NODE_NOT_FOUND', nodeId: end.nodeId });
    }
    const prepared = this.prepareEdge(source, target);
    if (!prepared.ok) return prepared;
    this.transact(surface, true, () => writeEdge(this.roots, prepared.value));
    return ok(prepared.value.id);
  }

  /** Crea el nodo y su vínculo en una sola transacción (ADR-0006). */
  convertElement(
    input: { elementId: string; node: NewNode },
    surface: EditSurface = 'flowEditor',
  ): WriteResult<{ nodeId: NodeId; bindingId: BindingId }> {
    if (this.snapshot.readOnly) return err({ code: 'READ_ONLY' });
    if (!elementIdSchema.safeParse(input.elementId).success) return err({ code: 'INVALID_NODE' });
    if (this.isElementBound(input.elementId))
      return err({ code: 'ELEMENT_ALREADY_BOUND', elementId: input.elementId });
    const created = this.prepareNode(input.node);
    if (!created.ok) return created;
    const bindingId = bindingIdSchema.safeParse(this.generateId('binding'));
    if (!bindingId.success) return err({ code: 'INVALID_NODE' });

    const binding: Binding = { id: bindingId.data, elementId: input.elementId, nodeIds: [created.value.id] };
    this.transact(surface, true, () => {
      writeNode(this.roots, created.value);
      writeBinding(this.roots, binding);
    });
    return ok({ nodeId: created.value.id, bindingId: binding.id });
  }

  bindElement(
    elementId: string,
    nodeIds: readonly NodeId[],
    surface: EditSurface = 'flowEditor',
  ): WriteResult<BindingId> {
    if (this.snapshot.readOnly) return err({ code: 'READ_ONLY' });
    if (!elementIdSchema.safeParse(elementId).success) return err({ code: 'INVALID_NODE' });
    if (this.isElementBound(elementId)) return err({ code: 'ELEMENT_ALREADY_BOUND', elementId });
    const unique = [...new Set(nodeIds)];
    if (unique.length === 0) return err({ code: 'INVALID_NODE' });
    if (unique.length > MAX_BINDING_NODES) return err({ code: 'LIMIT_EXCEEDED', limit: 'bindingNodes' });
    for (const nodeId of unique) {
      if (!this.snapshot.nodesById.has(nodeId)) return err({ code: 'NODE_NOT_FOUND', nodeId });
      if (this.snapshot.bindingByNodeId.has(nodeId)) return err({ code: 'NODE_ALREADY_BOUND', nodeId });
    }
    const bindingId = bindingIdSchema.safeParse(this.generateId('binding'));
    if (!bindingId.success) return err({ code: 'INVALID_NODE' });

    this.transact(surface, true, () =>
      writeBinding(this.roots, { id: bindingId.data, elementId, nodeIds: unique }),
    );
    return ok(bindingId.data);
  }

  unbindElement(elementId: string, surface: EditSurface = 'flowEditor'): boolean {
    if (this.snapshot.readOnly || !this.roots.bindings.has(elementId)) return false;
    this.transact(surface, true, () => this.roots.bindings.delete(elementId));
    return true;
  }

  /** Quita del vínculo los nodos que ya no existen; si queda vacío, lo borra. */
  pruneBinding(elementId: string, surface: EditSurface = 'flowEditor'): boolean {
    if (this.snapshot.readOnly) return false;
    const binding = this.snapshot.bindingByElementId.get(elementId);
    if (!binding) return false;
    const nodeIds = binding.nodeIds.filter((nodeId) => this.snapshot.nodesById.has(nodeId));
    if (nodeIds.length === binding.nodeIds.length) return false;
    this.transact(surface, true, () => {
      if (nodeIds.length === 0) this.roots.bindings.delete(elementId);
      else writeBinding(this.roots, { ...binding, nodeIds });
    });
    return true;
  }

  // ---------- Historia ----------

  undo(surface: EditSurface = 'flowEditor'): boolean {
    return this.travel(surface, 'undo');
  }

  redo(surface: EditSurface = 'flowEditor'): boolean {
    return this.travel(surface, 'redo');
  }

  /** El último paso de la historia de esa superficie: llamarlo justo después de la acción que muestra el aviso. */
  latestStep(surface: EditSurface): HistoryStep | null {
    const item = this.managers[surface].undoStack.at(-1);
    return item === undefined ? null : { surface, item };
  }

  /** False si después hubo otros cambios en esa superficie, o si el paso ya se deshizo. */
  isLatestStep(step: HistoryStep | null): boolean {
    return step !== null && this.managers[step.surface].undoStack.at(-1) === step.item;
  }

  /** El «Deshacer» de un aviso: deshace el paso solo si sigue siendo el último. Devuelve si lo deshizo. */
  undoStep(step: HistoryStep | null): boolean {
    if (step === null || !this.isLatestStep(step)) return false;
    return this.undo(step.surface);
  }

  /**
   * Hace `change` sumándolo al paso `step`, si sigue siendo el último: un solo «Deshacer» (o Ctrl+Z) revierte los dos.
   * Si no, `change` se hace igual, como un paso aparte. Solo se suman los cambios de la superficie del paso.
   */
  extendStep<T>(step: HistoryStep | null, change: () => T): T {
    if (step === null || !this.isLatestStep(step) || this.extendingSurface !== null) return change();
    this.extendingSurface = step.surface;
    try {
      return change();
    } finally {
      this.extendingSurface = null;
      this.managers[step.surface].stopCapturing();
    }
  }

  clearHistory(): void {
    this.lastFieldKey = null;
    this.managers.flowEditor.clear();
    this.managers.board.clear();
  }

  /** El id de undoTarget(surface): `flow:<processId>:<surface>`. */
  undoTargetId(surface: EditSurface): string {
    return `flow:${this.processId}:${surface}`;
  }

  /** Adaptador para el UndoCoordinator. id: undoTargetId(surface). */
  undoTarget(surface: EditSurface): UndoTarget {
    return undoManagerTarget({
      id: this.undoTargetId(surface),
      manager: this.managers[surface],
      undo: () => this.undo(surface),
      redo: () => this.redo(surface),
    });
  }

  /** Limpia las historias antes de destruirlas: quien las escucha (el UndoCoordinator) sabe que ya no pueden volver. */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    for (const cleanup of this.cleanups) cleanup();
    this.clearHistory();
    this.managers.flowEditor.destroy();
    this.managers.board.destroy();
    this.listeners.clear();
  }

  // ---------- Internos: escritura ----------

  /**
   * Una transacción con el origen de la superficie. Un cambio estructural corta la captura: es su propio paso. Dentro
   * de extendStep, en cambio, se suma al último paso.
   */
  private transact(surface: EditSurface, structural: boolean, change: () => void): void {
    const manager = this.managers[surface];
    if (surface === 'flowEditor' && structural) this.lastFieldKey = null;
    if (this.extendingSurface === surface) manager.lastChange = MERGE_WITH_LAST_STEP;
    else if (structural) manager.stopCapturing();
    this.doc.transact(change, ORIGIN_BY_SURFACE[surface]);
    if (structural) manager.stopCapturing();
  }

  /** Corta la captura solo si cambia el campo respecto del último cambio (o la suma al último paso, en extendStep). */
  private transactField(fieldKey: string, change: () => void): void {
    const manager = this.managers.flowEditor;
    if (this.extendingSurface === 'flowEditor') manager.lastChange = MERGE_WITH_LAST_STEP;
    else if (this.lastFieldKey !== fieldKey) manager.stopCapturing();
    this.lastFieldKey = fieldKey;
    this.doc.transact(change, FLOW_EDITOR_ORIGIN);
  }

  private travel(surface: EditSurface, direction: 'undo' | 'redo'): boolean {
    const manager = this.managers[surface];
    const can = direction === 'undo' ? manager.canUndo() : manager.canRedo();
    if (!can) return false;
    if (surface === 'flowEditor') this.lastFieldKey = null;
    manager.stopCapturing();
    const item = direction === 'undo' ? manager.undo() : manager.redo();
    return item !== null;
  }

  private editableNode(id: NodeId): WriteResult<{ node: FlowNode; nodeMap: Y.Map<unknown> }> {
    if (this.snapshot.readOnly) return err({ code: 'READ_ONLY' });
    const node = this.snapshot.nodesById.get(id);
    const nodeMap = node ? getNodeMap(this.roots, id) : undefined;
    if (!node || !nodeMap) return err({ code: 'NODE_NOT_FOUND', nodeId: id });
    return ok({ node, nodeMap });
  }

  private parseParameterValue(value: JsonValue): WriteResult<JsonValue> {
    const parsed = jsonValueSchema.safeParse(value);
    if (!parsed.success || !isStorableTopLevelValue(parsed.data)) return err({ code: 'INVALID_NODE' });
    return ok(parsed.data);
  }

  /** Valida un nodo nuevo (forma, límites, clave libre, valores que Yjs puede guardar) y le da su id. */
  private prepareNode(node: NewNode): WriteResult<FlowNode> {
    if (this.snapshot.readOnly) return err({ code: 'READ_ONLY' });
    if (this.snapshot.definition.nodes.length >= MAX_FLOW_NODES)
      return err({ code: 'LIMIT_EXCEEDED', limit: 'nodes' });
    if (node.key !== '' && this.snapshot.nodeIdByKey.has(node.key))
      return err({ code: 'KEY_TAKEN', key: node.key });

    const parsed = flowNodeSchema.safeParse({
      ...node,
      label: node.label.slice(0, MAX_NODE_LABEL_LENGTH),
      id: this.generateId('node'),
    });
    if (!parsed.success) return err({ code: 'INVALID_NODE' });
    const created = parsed.data;
    const storable =
      Object.values(created.parameters).every(isStorableTopLevelValue) &&
      isStorableTopLevelValue(created.credentials);
    if (!storable) return err({ code: 'INVALID_NODE' });
    if (!parametersFit(created.parameters)) return err({ code: 'LIMIT_EXCEEDED', limit: 'parameters' });
    return ok(created);
  }

  /** Valida una conexión nueva entre nodos que existen y le da su id. */
  private prepareEdge(source: PortRef, target: PortRef): WriteResult<FlowEdge> {
    const ends = [portRefSchema.safeParse(source), portRefSchema.safeParse(target)] as const;
    if (!ends[0].success || !ends[1].success) return err({ code: 'INVALID_NODE' });
    if (source.nodeId === target.nodeId) return err({ code: 'EDGE_SELF' });
    const duplicate = this.snapshot.definition.edges.some(
      (edge) =>
        edge.source.nodeId === source.nodeId &&
        edge.source.port === source.port &&
        edge.target.nodeId === target.nodeId &&
        edge.target.port === target.port,
    );
    if (duplicate) return err({ code: 'EDGE_DUPLICATE' });
    if (this.snapshot.definition.edges.length >= MAX_FLOW_EDGES)
      return err({ code: 'LIMIT_EXCEEDED', limit: 'edges' });
    const id = edgeIdSchema.safeParse(this.generateId('edge'));
    if (!id.success) return err({ code: 'INVALID_NODE' });
    return ok({ id: id.data, source: ends[0].data, target: ends[1].data });
  }

  private edgesFromPorts(nodeId: NodeId, ports: readonly string[]): EdgeId[] {
    if (ports.length === 0) return [];
    const pruned = new Set(ports);
    return this.snapshot.definition.edges
      .filter((edge) => edge.source.nodeId === nodeId && pruned.has(edge.source.port))
      .map((edge) => edge.id);
  }

  private isElementBound(elementId: string): boolean {
    return this.roots.bindings.has(elementId);
  }

  // ---------- Internos: lectura incremental ----------

  private observe(): void {
    const { nodes, edges, bindings, settings, meta } = this.roots;

    const onNodes = (events: Y.YEvent<Y.AbstractType<unknown>>[]) => {
      for (const event of events) {
        const first = event.path[0];
        if (event.target === nodes) for (const key of event.keys.keys()) this.dirtyNodes.add(key);
        else if (typeof first === 'string') this.dirtyNodes.add(first);
      }
    };
    const onEdges = (event: Y.YMapEvent<unknown>) =>
      event.keysChanged.forEach((key) => this.dirtyEdges.add(key));
    const onBindings = (event: Y.YMapEvent<unknown>) =>
      event.keysChanged.forEach((key) => this.dirtyBindings.add(key));
    const onSettings = () => {
      this.settingsDirty = true;
    };
    const onMeta = () => {
      this.metaDirty = true;
    };
    // Los UndoManager se crearon antes: en afterTransaction ya actualizaron sus pilas.
    const onAfterTransaction = () => this.refresh();
    const onHistory = () => this.refresh();

    nodes.observeDeep(onNodes);
    edges.observe(onEdges);
    bindings.observe(onBindings);
    settings.observe(onSettings);
    meta.observe(onMeta);
    this.doc.on('afterTransaction', onAfterTransaction);
    for (const manager of Object.values(this.managers)) {
      manager.on('stack-item-added', onHistory);
      manager.on('stack-item-popped', onHistory);
      manager.on('stack-item-updated', onHistory);
      manager.on('stack-cleared', onHistory);
    }

    this.cleanups.push(() => {
      nodes.unobserveDeep(onNodes);
      edges.unobserve(onEdges);
      bindings.unobserve(onBindings);
      settings.unobserve(onSettings);
      meta.unobserve(onMeta);
      this.doc.off('afterTransaction', onAfterTransaction);
      for (const manager of Object.values(this.managers)) {
        manager.off('stack-item-added', onHistory);
        manager.off('stack-item-popped', onHistory);
        manager.off('stack-item-updated', onHistory);
        manager.off('stack-cleared', onHistory);
      }
    });
  }

  /** Vuelve a leer solo lo tocado y avisa una vez, si algo cambió. */
  private refresh(): void {
    if (this.destroyed) return;
    const next = this.buildSnapshot(this.snapshot);
    if (next === this.snapshot) return;
    this.snapshot = next;
    for (const listener of this.listeners) listener();
  }

  private buildSnapshot(previous: FlowSnapshot | null): FlowSnapshot {
    const { nodes: nodesMap, edges: edgesMap, bindings: bindingsMap } = this.roots;
    const nodesChanged = readDirty(this.dirtyNodes, this.nodeCache, nodesMap, (value, key) => {
      const read = readNode(key, value);
      return read ? { value: read.node, ignored: read.ignoredParameters } : { value: null, ignored: 1 };
    });
    const edgesChanged = readDirty(this.dirtyEdges, this.edgeCache, edgesMap, (value, key) => {
      const edge = readEdge(key, value);
      return { value: edge, ignored: edge ? 0 : 1 };
    });
    const bindingsChanged = readDirty(this.dirtyBindings, this.bindingCache, bindingsMap, (value, key) => {
      const binding = readBinding(key, value);
      return { value: binding, ignored: binding ? 0 : 1 };
    });
    const settingsChanged = this.settingsDirty && this.readSettingsEntry();
    const metaChanged = this.metaDirty && this.readMetaEntry();
    const history = this.readHistory(previous?.history);
    const historyChanged = history !== previous?.history;

    if (previous && !nodesChanged && !edgesChanged && !bindingsChanged && !settingsChanged && !metaChanged) {
      return historyChanged ? { ...previous, history } : previous;
    }

    const nodes =
      nodesChanged || !previous ? sortedValues(this.nodeCache, (node) => node.id) : previous.definition.nodes;
    const edges =
      edgesChanged || !previous ? sortedValues(this.edgeCache, (edge) => edge.id) : previous.definition.edges;
    const bindings =
      bindingsChanged || !previous
        ? sortedValues(this.bindingCache, (binding) => binding.elementId)
        : previous.definition.bindings;
    const settings = settingsChanged || !previous ? this.settings.value : previous.definition.settings;

    const nodeIndexes = nodesChanged || !previous ? indexNodes(nodes) : previous;
    const bindingIndexes = bindingsChanged || !previous ? indexBindings(bindings) : previous;

    return {
      processId: this.processId,
      readOnly: this.meta.readOnly,
      revision: (previous?.revision ?? 0) + 1,
      definition: { schemaVersion: FLOW_SCHEMA_VERSION, nodes, edges, bindings, settings },
      nodesById: nodeIndexes.nodesById,
      nodeIdByKey: nodeIndexes.nodeIdByKey,
      edgesById:
        edgesChanged || !previous ? new Map(edges.map((edge) => [edge.id, edge])) : previous.edgesById,
      bindingByElementId: bindingIndexes.bindingByElementId,
      bindingByNodeId: bindingIndexes.bindingByNodeId,
      ignoredEntries:
        countIgnored(this.nodeCache) +
        countIgnored(this.edgeCache) +
        countIgnored(this.bindingCache) +
        this.settings.ignored +
        this.meta.ignored,
      history,
    };
  }

  private readSettingsEntry(): boolean {
    this.settingsDirty = false;
    const value = readSettings(this.roots.settings);
    const ignored = SETTINGS_FIELDS.filter(
      (field) => this.roots.settings.get(field) !== undefined && value[field] === undefined,
    ).length;
    if (sameJson(value, this.settings.value) && ignored === this.settings.ignored) return false;
    this.settings = { value, ignored };
    return true;
  }

  private readMetaEntry(): boolean {
    this.metaDirty = false;
    const meta = readMeta(this.roots.meta);
    const next = {
      readOnly: meta !== null && meta.schemaVersion > FLOW_SCHEMA_VERSION,
      ignored: meta === null && this.roots.meta.size > 0 ? 1 : 0,
    };
    if (next.readOnly === this.meta.readOnly && next.ignored === this.meta.ignored) return false;
    this.meta = next;
    return true;
  }

  private readHistory(previous: FlowSnapshot['history'] | undefined): FlowSnapshot['history'] {
    const read = (surface: EditSurface): HistoryState => {
      const manager = this.managers[surface];
      const state = { canUndo: manager.canUndo(), canRedo: manager.canRedo() };
      const before = previous?.[surface];
      return before && before.canUndo === state.canUndo && before.canRedo === state.canRedo ? before : state;
    };
    const flowEditor = read('flowEditor');
    const board = read('board');
    if (previous && previous.flowEditor === flowEditor && previous.board === board) return previous;
    return { flowEditor, board };
  }
}

/**
 * Relee del mapa del documento solo las claves tocadas. Devuelve true si había alguna. Una entrada que lanza al leerla
 * cuenta como inválida y las claves se vacían igual: si quedaran, el snapshot no volvería a cambiar nunca.
 */
function readDirty<T>(
  dirty: Set<string>,
  cache: EntryCache<T>,
  map: Y.Map<unknown>,
  read: (value: unknown, key: string) => { readonly value: T | null; readonly ignored: number },
): boolean {
  if (dirty.size === 0) return false;
  for (const key of dirty) {
    if (map.has(key)) cache.set(key, readSafely(read, map.get(key), key));
    else cache.delete(key);
  }
  dirty.clear();
  return true;
}

function readSafely<T>(
  read: (value: unknown, key: string) => { readonly value: T | null; readonly ignored: number },
  value: unknown,
  key: string,
): { readonly value: T | null; readonly ignored: number } {
  try {
    return read(value, key);
  } catch {
    return { value: null, ignored: 1 };
  }
}

function sortedValues<T>(cache: EntryCache<T>, idOf: (value: T) => string): T[] {
  const values: T[] = [];
  for (const entry of cache.values()) if (entry.value !== null) values.push(entry.value);
  return values.sort((a, b) => compareText(idOf(a), idOf(b)));
}

function countIgnored<T>(cache: EntryCache<T>): number {
  let ignored = 0;
  for (const entry of cache.values()) ignored += entry.ignored;
  return ignored;
}

/** `nodes` viene ordenado por id: ante una clave repetida, gana el de id menor. */
function indexNodes(nodes: readonly FlowNode[]): Pick<FlowSnapshot, 'nodesById' | 'nodeIdByKey'> {
  const nodesById = new Map<NodeId, FlowNode>();
  const nodeIdByKey = new Map<string, NodeId>();
  for (const node of nodes) {
    nodesById.set(node.id, node);
    if (!nodeIdByKey.has(node.key)) nodeIdByKey.set(node.key, node.id);
  }
  return { nodesById, nodeIdByKey };
}

/** `bindings` viene ordenado por elementId: un nodo en dos vínculos queda con el de elementId menor. */
function indexBindings(
  bindings: readonly Binding[],
): Pick<FlowSnapshot, 'bindingByElementId' | 'bindingByNodeId'> {
  const bindingByElementId = new Map<string, Binding>();
  const bindingByNodeId = new Map<NodeId, Binding>();
  for (const binding of bindings) {
    bindingByElementId.set(binding.elementId, binding);
    for (const nodeId of binding.nodeIds)
      if (!bindingByNodeId.has(nodeId)) bindingByNodeId.set(nodeId, binding);
  }
  return { bindingByElementId, bindingByNodeId };
}
