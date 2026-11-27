import type { CatalogIndex, EdgeId, NodeId, PortRef } from '@nodeinfinite/contracts';
import { checkConnection } from '@nodeinfinite/flow-rules';
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  MiniMap,
  Panel,
  ReactFlow,
  useReactFlow,
  useViewportStore,
  type Connection,
  type EdgeChangeset,
  type EdgeTypes,
  type FinalConnectionState,
  type NodeChangeset,
  type NodeTypes,
  type Viewport,
} from '@xyflow/react';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';

import { useAnnounce, useToast } from '../../../components/ui/toast';
import { flowCanvasAriaLabels } from '../../../i18n/es/flow-editor';
import { t } from '../../../i18n/t';
import { useTheme } from '../../../app/use-theme';
import { isEditableTarget, prefersReducedMotion } from '../../../shared/dom';
import { useFlowSnapshot, type FlowStore } from '../../flow-document';
import { connectPorts, deleteWithUndo, describeCommandFailure } from '../model/canvas-commands';
import type { FlowValidationService } from '../model/flow-validation-service';
import { neighborInDirection, type Direction } from '../model/keyboard-navigation';
import { GRID, NODE_BASE_HEIGHT, NODE_WIDTH, snapToGrid } from '../model/placement';
import type { PaletteRequest } from '../palette/palette-model';
import { EmptyFlowHint } from './EmptyFlowHint';
import {
  portFromHandle,
  toCanvasEdges,
  toCanvasNodes,
  type FlowCanvasEdge,
  type FlowCanvasNode,
} from './flow-canvas-adapter';
import { FlowCanvasToolbar } from './FlowCanvasToolbar';
import { FlowCanvasUiContext, type FlowCanvasUi } from './flow-canvas-ui-context';
import { FlowEdge } from './FlowEdge';
import { FlowNodeCard } from './FlowNodeCard';
import { portDisplayLabel } from './PortHandles';

export type FlowFocusRequest = {
  readonly nodeIds: readonly NodeId[];
  readonly select: boolean;
  readonly nonce: number;
};
export type FlowCanvasProps = {
  store: FlowStore;
  catalog: CatalogIndex;
  validation: FlowValidationService;
  bindingLabels: ReadonlyMap<NodeId, string>;
  selectedNodeIds: readonly NodeId[];
  focusRequest: FlowFocusRequest | null;
  readOnly: boolean;
  hasConvertibleSteps: boolean;
  initialViewport: Viewport | null;
  onViewportChange: (viewport: Viewport) => void;
  onSelectionChange: (nodeIds: readonly NodeId[]) => void;
  onOpenInspector: (nodeId: NodeId) => void;
  onOpenConnections: (nodeId: NodeId, port?: string) => void;
  onShowInBoard: (elementId: string) => void;
  onRequestPalette: (request: PaletteRequest) => void;
  onConvertFromBoard: () => void;
  /** Nombre del proceso, para el nombre accesible del lienzo («Flujo de «Turnos y reservas»»). */
  processName?: string;
  /** Lienzo chico del panel del paso (ADR-0017): sin minimapa ni barra de herramientas. */
  compact?: boolean | undefined;
  /** Sin cámara recordada, arranca encuadrando estos nodos (los de un paso) en vez de todo el flujo. */
  fitNodeIds?: readonly NodeId[] | undefined;
};

const nodeTypes = { flowNode: FlowNodeCard } satisfies NodeTypes;
const edgeTypes = { flowEdge: FlowEdge } satisfies EdgeTypes;

/** Con más nodos que esto, xyflow dibuja solo los que se ven. */
const VIRTUALIZE_THRESHOLD = 100;
/** Debajo de este zoom, las tarjetas muestran menos detalle (data-lod="low"). */
const LOW_DETAIL_ZOOM = 0.45;
const ENTERING_MS = 400;
const CAMERA_MS = 300;

const ARROW_DIRECTIONS: Readonly<Record<string, Direction>> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};
const ARROW_STEPS: Readonly<Record<Direction, { readonly dx: number; readonly dy: number }>> = {
  left: { dx: -GRID, dy: 0 },
  right: { dx: GRID, dy: 0 },
  up: { dx: 0, dy: -GRID },
  down: { dx: 0, dy: GRID },
};

type CanvasGraph = { readonly nodes: FlowCanvasNode[]; readonly edges: FlowCanvasEdge[] };

/** Lo que vive solo mientras el lienzo está montado: qué nodos son nuevos en la sesión y sus timers. */
type CanvasSession = {
  readonly known: Set<string>;
  readonly entering: Set<NodeId>;
  readonly timers: Set<ReturnType<typeof setTimeout>>;
};

function cameraDuration(): number {
  return prefersReducedMotion() ? 0 : CAMERA_MS;
}

/** El lienzo de la vista técnica (docs/12-vista-tecnica.md §10.2, §10.3, §10.5 y §10.9). */
export function FlowCanvas(props: FlowCanvasProps) {
  const {
    store,
    catalog,
    validation,
    bindingLabels,
    selectedNodeIds,
    focusRequest,
    hasConvertibleSteps,
    initialViewport,
    onViewportChange,
    onSelectionChange,
    onOpenInspector,
    onOpenConnections,
    onShowInBoard,
    onRequestPalette,
    onConvertFromBoard,
    processName,
    compact = false,
    fitNodeIds,
  } = props;
  const flow = useReactFlow<FlowCanvasNode, FlowCanvasEdge>();
  const { theme } = useTheme();
  const showToast = useToast();
  const announce = useAnnounce();
  const helpId = useId();
  const snapshot = useFlowSnapshot(store);
  const readOnly = props.readOnly || snapshot.readOnly;
  const lowDetail = useViewportStore((state) => state.transform[2] < LOW_DETAIL_ZOOM);
  const containerRef = useRef<HTMLDivElement>(null);
  const handledFocusNonce = useRef<number | null>(null);

  const [session] = useState<CanvasSession>(() => ({
    known: new Set(store.getSnapshot().definition.nodes.map((node) => node.id)),
    entering: new Set(),
    timers: new Set(),
  }));

  const rebuild = useCallback(
    (previous: CanvasGraph): CanvasGraph => {
      const current = store.getSnapshot();
      const nodes = toCanvasNodes({
        snapshot: current,
        catalog,
        previous: previous.nodes,
        getIssues: (nodeId) => validation.getNodeSummary(nodeId),
        entering: session.entering,
        describedBy: helpId,
      });
      return { nodes, edges: toCanvasEdges({ snapshot: current, nodes, previous: previous.edges }) };
    },
    [store, catalog, validation, session, helpId],
  );

  // El estado de xyflow arranca con el documento y después lo sigue por suscripción (nunca con setState en un efecto).
  const [graph, setGraph] = useState<CanvasGraph>(() => rebuild({ nodes: [], edges: [] }));

  useEffect(() => {
    const sync = () => setGraph((previous) => rebuild(previous));
    const onStoreChange = () => {
      const fresh: NodeId[] = [];
      for (const node of store.getSnapshot().definition.nodes) {
        if (session.known.has(node.id)) continue;
        session.known.add(node.id);
        session.entering.add(node.id);
        fresh.push(node.id);
      }
      if (fresh.length > 0) {
        const timer = setTimeout(() => {
          session.timers.delete(timer);
          for (const id of fresh) session.entering.delete(id);
          sync();
        }, ENTERING_MS);
        session.timers.add(timer);
      }
      sync();
    };
    const unsubscribeStore = store.subscribe(onStoreChange);
    const unsubscribeValidation = validation.subscribe(sync);
    return () => {
      unsubscribeStore();
      unsubscribeValidation();
      for (const timer of session.timers) clearTimeout(timer);
      session.timers.clear();
    };
  }, [store, validation, session, rebuild]);

  // Selección controlada: se aplica en el render y solo se recrean los nodos cuyo `selected` cambió.
  const selectedSet = useMemo(() => new Set<string>(selectedNodeIds), [selectedNodeIds]);
  const displayNodes = useMemo(
    () =>
      graph.nodes.map((node) =>
        (node.selected ?? false) === selectedSet.has(node.id)
          ? node
          : { ...node, selected: selectedSet.has(node.id) },
      ),
    [graph.nodes, selectedSet],
  );

  /** Los ids que existen en el documento, en su orden: así se pasa de un string de xyflow a un NodeId. */
  const existingNodeIds = useCallback(
    (ids: Iterable<string>): NodeId[] => {
      const wanted = new Set(ids);
      return store
        .getSnapshot()
        .definition.nodes.filter((node) => wanted.has(node.id))
        .map((node) => node.id);
    },
    [store],
  );

  const changeSelection = useCallback(
    (next: Iterable<string>) => {
      const ids = existingNodeIds(next);
      const same = ids.length === selectedSet.size && ids.every((id) => selectedSet.has(id));
      if (!same) onSelectionChange(ids);
    },
    [existingNodeIds, selectedSet, onSelectionChange],
  );

  // ---------- Cámara y foco ----------

  const nodeElement = useCallback((nodeId: string): HTMLElement | null => {
    const elements = containerRef.current?.querySelectorAll<HTMLElement>('.react-flow__node') ?? [];
    for (const element of elements) if (element.dataset.id === nodeId) return element;
    return null;
  }, []);

  /** Si el nodo quedó fuera de la vista, la centra en él sin cambiar el zoom. */
  const ensureVisible = useCallback(
    (nodeId: NodeId) => {
      const node = store.getNode(nodeId);
      const container = containerRef.current;
      // Sin medidas (todavía no se dibujó) no se sabe qué se ve: no se mueve la cámara.
      if (!node || !container || container.clientWidth === 0 || container.clientHeight === 0) return;
      const { x, y, zoom } = flow.getViewport();
      const left = node.position.x * zoom + x;
      const top = node.position.y * zoom + y;
      const inside =
        left >= 0 &&
        top >= 0 &&
        left + NODE_WIDTH * zoom <= container.clientWidth &&
        top + NODE_BASE_HEIGHT * zoom <= container.clientHeight;
      if (!inside)
        void flow.setCenter(node.position.x + NODE_WIDTH / 2, node.position.y + NODE_BASE_HEIGHT / 2, {
          zoom,
          duration: cameraDuration(),
        });
    },
    [store, flow],
  );

  useEffect(() => {
    if (!focusRequest || handledFocusNonce.current === focusRequest.nonce) return;
    const request = focusRequest;
    const timer = setTimeout(() => {
      handledFocusNonce.current = request.nonce;
      if (request.select) changeSelection(request.nodeIds);
      if (request.nodeIds.length > 0)
        void flow.fitView({
          nodes: request.nodeIds.map((id) => ({ id })),
          padding: 0.3,
          maxZoom: Math.max(flow.getZoom(), 1),
          duration: cameraDuration(),
        });
      const [first] = request.nodeIds;
      if (first !== undefined) nodeElement(first)?.focus({ preventScroll: true });
    }, 0);
    return () => clearTimeout(timer);
  }, [focusRequest, flow, changeSelection, nodeElement]);

  // ---------- Acciones ----------

  const deleteNodesAndEdges = useCallback(
    (nodeIds: readonly NodeId[], edgeIds: readonly EdgeId[]) => {
      if (readOnly) return;
      const removed = deleteWithUndo(store, { nodeIds, edgeIds }, showToast, { bindingLabels });
      if (removed.removedNodes > 0) {
        onSelectionChange(selectedNodeIds.filter((id) => !nodeIds.includes(id)));
        containerRef.current?.focus({ preventScroll: true });
      }
    },
    [readOnly, store, showToast, onSelectionChange, selectedNodeIds, bindingLabels],
  );

  const requestAdd = useCallback(() => {
    if (!readOnly) onRequestPalette({ kind: 'add' });
  }, [readOnly, onRequestPalette]);

  const addAfter = useCallback(
    (nodeId: NodeId, port: string) => {
      if (readOnly) return;
      const node = graph.nodes.find((candidate) => candidate.id === nodeId);
      const output = node?.data.outputs.find((candidate) => candidate.name === port);
      if (!node || !output) return;
      onRequestPalette({
        kind: 'after',
        source: { nodeId, port },
        sourceLabel: node.data.node.label,
        portLabel: portDisplayLabel(output, 'output'),
      });
    },
    [readOnly, graph.nodes, onRequestPalette],
  );

  const ui = useMemo<FlowCanvasUi>(
    () => ({
      validation,
      bindingLabels,
      readOnly,
      singleSelection: selectedNodeIds.length === 1,
      openInspector: onOpenInspector,
      openConnections: (nodeId, port) => onOpenConnections(nodeId, port),
      showInBoard: onShowInBoard,
      addAfter,
      remove: (nodeId) => deleteNodesAndEdges([nodeId], []),
    }),
    [
      validation,
      bindingLabels,
      readOnly,
      selectedNodeIds.length,
      onOpenInspector,
      onOpenConnections,
      onShowInBoard,
      addAfter,
      deleteNodesAndEdges,
    ],
  );

  // ---------- Eventos de xyflow ----------

  const onNodesChange = useCallback(
    (changes: NodeChangeset<FlowCanvasNode>) => {
      const selects = changes.getByType('select');
      if (selects.length > 0) {
        const next = new Set(selectedSet);
        for (const change of selects) {
          if (change.selected) next.add(change.id);
          else next.delete(change.id);
          changes.remove(change);
        }
        changeSelection(next);
      }
      if (!changes.isEmpty())
        setGraph((previous) => ({ ...previous, nodes: changes.applyTo(previous.nodes) }));
    },
    [selectedSet, changeSelection],
  );

  const onEdgesChange = useCallback((changes: EdgeChangeset<FlowCanvasEdge>) => {
    setGraph((previous) => ({ ...previous, edges: changes.applyTo(previous.edges) }));
  }, []);

  const commitDrag = useCallback(
    (dragged: readonly FlowCanvasNode[]) => {
      if (readOnly || dragged.length === 0) return;
      store.moveNodes(
        dragged.map((node) => ({ id: node.data.node.id, position: snapToGrid(node.position) })),
      );
    },
    [readOnly, store],
  );

  /** Los dos extremos de una conexión de xyflow como PortRef del documento. */
  const toPortRefs = useCallback(
    (connection: Pick<Connection, 'source' | 'target' | 'sourceHandle' | 'targetHandle'>) => {
      const sourcePort = portFromHandle(connection.sourceHandle, 'output');
      const targetPort = portFromHandle(connection.targetHandle, 'input');
      const [sourceId] = existingNodeIds([connection.source]);
      const [targetId] = existingNodeIds([connection.target]);
      if (sourcePort === null || targetPort === null || sourceId === undefined || targetId === undefined)
        return null;
      const source: PortRef = { nodeId: sourceId, port: sourcePort };
      const target: PortRef = { nodeId: targetId, port: targetPort };
      return { source, target };
    },
    [existingNodeIds],
  );

  const isValidConnection = useCallback(
    (connection: FlowCanvasEdge | Connection) => {
      if (readOnly) return false;
      const refs = toPortRefs({
        source: connection.source,
        target: connection.target,
        sourceHandle: connection.sourceHandle ?? null,
        targetHandle: connection.targetHandle ?? null,
      });
      return (
        refs !== null && checkConnection(store.getSnapshot().definition, catalog, refs.source, refs.target).ok
      );
    },
    [readOnly, toPortRefs, store, catalog],
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      const refs = toPortRefs(connection);
      if (refs === null) return;
      const result = connectPorts(store, catalog, refs.source, refs.target);
      if (!result.ok) announce(describeCommandFailure(result.error));
    },
    [toPortRefs, store, catalog, announce],
  );

  /** Una conexión inválida no se dibuja: se anuncia por qué (docs/12 §10.5). */
  const onConnectEnd = useCallback(
    (_event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
      if (readOnly || state.isValid !== false || !state.fromHandle || !state.toHandle) return;
      const [from, to] =
        state.fromHandle.type === 'source'
          ? [state.fromHandle, state.toHandle]
          : [state.toHandle, state.fromHandle];
      const refs = toPortRefs({
        source: from.nodeId,
        target: to.nodeId,
        sourceHandle: from.id ?? null,
        targetHandle: to.id ?? null,
      });
      if (refs === null) return;
      const check = checkConnection(store.getSnapshot().definition, catalog, refs.source, refs.target);
      if (!check.ok) announce(describeCommandFailure(check.error));
    },
    [readOnly, toPortRefs, store, catalog, announce],
  );

  // ---------- Teclado (docs/12 §10.9) ----------

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || isEditableTarget(event.target)) return;
    const key = event.key.toLowerCase();
    const withModifier = event.ctrlKey || event.metaKey;

    if (withModifier && key === 'k') {
      event.preventDefault();
      requestAdd();
      return;
    }
    if (withModifier && key === 'z' && !event.shiftKey) {
      event.preventDefault();
      if (!readOnly) store.undo('flowEditor');
      return;
    }
    if (withModifier && (key === 'y' || (key === 'z' && event.shiftKey))) {
      event.preventDefault();
      if (!readOnly) store.redo('flowEditor');
      return;
    }
    if (withModifier || event.altKey) return;

    const focusedElement =
      event.target instanceof Element ? event.target.closest<HTMLElement>('.react-flow__node') : null;
    const [focusedId] = focusedElement?.dataset.id ? existingNodeIds([focusedElement.dataset.id]) : [];

    if (event.key === 'Delete' || event.key === 'Backspace') {
      if (readOnly) return;
      const edgeIds = graph.edges.flatMap((edge) => (edge.selected && edge.data ? [edge.data.edge.id] : []));
      if (selectedNodeIds.length === 0 && edgeIds.length === 0) return;
      event.preventDefault();
      deleteNodesAndEdges(selectedNodeIds, edgeIds);
      return;
    }
    if (event.key === 'Escape') {
      if (selectedNodeIds.length > 0) {
        event.preventDefault();
        onSelectionChange([]);
      }
      return;
    }
    if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      void flow.zoomIn({ duration: cameraDuration() });
      return;
    }
    if (event.key === '-') {
      event.preventDefault();
      void flow.zoomOut({ duration: cameraDuration() });
      return;
    }
    if (focusedId === undefined) return;

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (event.key === 'Enter' && selectedSet.has(focusedId)) onOpenInspector(focusedId);
      else changeSelection([focusedId]);
      return;
    }

    const direction = ARROW_DIRECTIONS[event.key];
    if (direction === undefined) return;
    event.preventDefault();
    if (event.shiftKey) {
      if (readOnly) return;
      const moving = selectedSet.has(focusedId) ? selectedNodeIds : [focusedId];
      const { dx, dy } = ARROW_STEPS[direction];
      store.moveNodes(
        moving.flatMap((id) => {
          const node = store.getNode(id);
          return node ? [{ id, position: { x: node.position.x + dx, y: node.position.y + dy } }] : [];
        }),
      );
      return;
    }
    const neighbor = neighborInDirection(store.getSnapshot().definition, focusedId, direction);
    if (neighbor === null) return;
    changeSelection([neighbor]);
    nodeElement(neighbor)?.focus({ preventScroll: true });
    ensureVisible(neighbor);
  };

  const isEmpty = snapshot.definition.nodes.length === 0;
  const fitViewOptions = useMemo(
    () => ({
      padding: 0.2,
      maxZoom: 1,
      ...(fitNodeIds !== undefined && fitNodeIds.length > 0 && { nodes: fitNodeIds.map((id) => ({ id })) }),
    }),
    [fitNodeIds],
  );

  return (
    <FlowCanvasUiContext value={ui}>
      <div
        ref={containerRef}
        tabIndex={-1}
        className="relative h-full w-full outline-none"
        data-lod={lowDetail ? 'low' : 'normal'}
        onKeyDown={onKeyDown}
      >
        <p id={helpId} className="sr-only">
          {t('flowEditor.canvas.keyboardHelp')}
        </p>
        <ReactFlow<FlowCanvasNode, FlowCanvasEdge>
          nodes={displayNodes}
          edges={graph.edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onConnectEnd={onConnectEnd}
          isValidConnection={isValidConnection}
          onNodeDragStop={(_, __, dragged) => commitDrag(dragged)}
          onSelectionDragStop={(_, dragged) => commitDrag(dragged)}
          onNodeDoubleClick={(_, node) => onOpenInspector(node.data.node.id)}
          onPaneClick={() => changeSelection([])}
          onMoveEnd={(_, viewport) => onViewportChange(viewport)}
          {...(initialViewport ? { defaultViewport: initialViewport } : { fitView: true })}
          fitViewOptions={fitViewOptions}
          className="nf-flow-canvas"
          forceColorMode={theme}
          ariaLabelConfig={flowCanvasAriaLabels}
          aria-label={
            processName === undefined
              ? t('flowEditor.canvas.ariaLabel')
              : t('workspace.canvasLabel', { name: processName })
          }
          snapToGrid
          snapGrid={[GRID, GRID]}
          connectionMode={ConnectionMode.Strict}
          disableKeyboardA11y
          nodesFocusable
          edgesFocusable={false}
          nodesDraggable={!readOnly}
          nodesConnectable={!readOnly}
          deleteKeyCode={null}
          onlyRenderVisibleElements={graph.nodes.length > VIRTUALIZE_THRESHOLD}
          zoomOnDoubleClick={false}
          elevateNodesOnSelect={false}
          minZoom={0.2}
          maxZoom={2}
        >
          <Background variant={BackgroundVariant.Dots} gap={GRID} size={1.5} />
          <Controls showInteractive={false} position="bottom-left" />
          {!compact && (
            <>
              <MiniMap<FlowCanvasNode>
                position="bottom-right"
                pannable
                zoomable
                nodeColor={(node) =>
                  node.data.nodeType
                    ? `var(--category-${node.data.nodeType.category})`
                    : 'var(--category-subprocess)'
                }
              />
              <Panel position="top-left">
                <FlowCanvasToolbar
                  readOnly={readOnly}
                  canUndo={snapshot.history.flowEditor.canUndo}
                  canRedo={snapshot.history.flowEditor.canRedo}
                  onAdd={requestAdd}
                  onUndo={() => store.undo('flowEditor')}
                  onRedo={() => store.redo('flowEditor')}
                  onFitView={() => void flow.fitView({ padding: 0.2, maxZoom: 1, duration: cameraDuration() })}
                />
              </Panel>
            </>
          )}
        </ReactFlow>

        {isEmpty && !compact && (
          <EmptyFlowHint
            readOnly={readOnly}
            hasConvertibleSteps={hasConvertibleSteps}
            onAddTrigger={() => onRequestPalette({ kind: 'addTrigger' })}
            onConvertFromBoard={onConvertFromBoard}
          />
        )}
      </div>
    </FlowCanvasUiContext>
  );
}
