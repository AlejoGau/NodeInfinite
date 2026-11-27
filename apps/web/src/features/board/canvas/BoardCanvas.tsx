import { type BoardElement, type ElementSide, type StickyColor } from '@nodeinfinite/contracts';
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  MiniMap,
  Panel,
  ReactFlow,
  useReactFlow,
  type Connection,
  type EdgeChangeset,
  type NodeChangeset,
  type OnSelectionChangeParams,
  type Viewport,
} from '@xyflow/react';
import { MessagesSquare, StickyNote, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';

import { Button } from '../../../components/ui/Button';
import { IconButton } from '../../../components/ui/IconButton';
import { useToast } from '../../../components/ui/toast';
import { canvasAriaLabels } from '../../../i18n/es';
import { t } from '../../../i18n/t';
import { cx, isEditableTarget, prefersReducedMotion } from '../../../shared/dom';
import { newId } from '../../../shared/ids';
import { useBoardSnapshot } from '../use-board';
import type { BoardHistory, BoardStepsApi } from '../conversion';
import type { BoardStore, GeometryUpdate } from '../model/board-store';
import { createElement, type NewElementKind } from '../model/element-factory';
import { absoluteRect, cascadePoint, findFrameAt, type Point, type Rect } from '../model/geometry';
import { BoardUiContext, type BoardUi } from './board-ui-context';
import { boardUndoToastAction } from './board-undo-toast';
import { BoardToolbar, TOOL_SHORTCUTS } from './BoardToolbar';
import { isElementSide, toFlowEdges, toFlowNodes, type BoardEdge, type BoardNode } from './flow-adapter';
import { boardNodeTypes } from './nodes';

/** Encuadrar un elemento; con `select`, además seleccionarlo (por ejemplo, al llegar con «Ver en el tablero»). */
export type FocusRequest = { elementId: string; nonce: number; select?: boolean };

export type BoardCanvasProps = {
  store: BoardStore;
  focusRequest: FocusRequest | null;
  onOpenAssistant: () => void;
  /** Por defecto, la del store. En la vista negocio, la del UndoCoordinator (deshace también conversiones). */
  history?: BoardHistory;
  /** Sin esto, el tablero se ve como antes de la vista técnica. */
  steps?: BoardStepsApi | null;
  initialViewport?: Viewport | null;
  onViewportChange?: (viewport: Viewport) => void;
  onSelectionChange?: (elementIds: readonly string[]) => void;
};

const MINIMAP_COLORS: Record<BoardElement['kind'], string> = {
  sticky: 'var(--sticky-yellow)',
  shape: 'var(--canvas-surface)',
  text: 'var(--canvas-dot)',
  frame: 'transparent',
};

/** El lienzo libre del inicio: notas, formas, texto, flechas y procesos (marcos). */
export function BoardCanvas({
  store,
  focusRequest,
  onOpenAssistant,
  history,
  steps = null,
  initialViewport = null,
  onViewportChange,
  onSelectionChange: notifySelection,
}: BoardCanvasProps) {
  const snapshot = useBoardSnapshot(store);
  const flow = useReactFlow<BoardNode, BoardEdge>();
  const showToast = useToast();
  const wrapperRef = useRef<HTMLDivElement>(null);

  // Los nodos del lienzo arrancan con el documento y después lo siguen por suscripción.
  // Lo que es solo de la vista (selección, arrastre en curso) vive acá y no en el documento.
  const [nodes, setNodes] = useState<BoardNode[]>(() =>
    toFlowNodes(store.getSnapshot().elements, [], null, steps),
  );
  const [edges, setEdges] = useState<BoardEdge[]>(() => toFlowEdges(store.getSnapshot().connectors, []));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [connectFromId, setConnectFromId] = useState<string | null>(null);
  const pendingSelection = useRef<ReadonlySet<string> | null>(null);
  const nodesRef = useRef(nodes);
  // Con una cámara guardada (al volver de la vista técnica) no se vuelve a encuadrar todo.
  const didInitialFit = useRef(initialViewport !== null);

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  // ---------- Documento → lienzo ----------

  useEffect(
    () =>
      store.subscribe(() => {
        const { elements, connectors } = store.getSnapshot();
        const forced = pendingSelection.current;
        pendingSelection.current = null;
        setNodes((previous) => toFlowNodes(elements, previous, forced, steps));
        setEdges((previous) => toFlowEdges(connectors, previous));
      }),
    [store, steps],
  );

  // Los estados de los pasos cambian sin que cambie el tablero (un flujo que carga, una conversión).
  useEffect(
    () =>
      steps?.subscribe(() => {
        const { elements } = store.getSnapshot();
        setNodes((previous) => toFlowNodes(elements, previous, null, steps));
      }),
    [store, steps],
  );

  // Al abrir, encuadrar lo que ya había.
  useEffect(() => {
    if (didInitialFit.current || nodes.length === 0) return;
    didInitialFit.current = true;
    const timer = window.setTimeout(() => void flow.fitView({ padding: 0.2, maxZoom: 1 }), 50);
    return () => window.clearTimeout(timer);
  }, [nodes.length, flow]);

  // Encuadrar un elemento pedido desde afuera (por ejemplo, un proceso que agregó el asistente).
  useEffect(() => {
    if (!focusRequest) return;
    const { elementId, select } = focusRequest;
    const timer = window.setTimeout(() => {
      // La selección se aplica acá, en el callback, y no en el cuerpo del efecto.
      if (select)
        setNodes((current) => current.map((node) => ({ ...node, selected: node.id === elementId })));
      void flow.fitView({
        nodes: [{ id: elementId }],
        padding: 0.25,
        maxZoom: 1.1,
        duration: prefersReducedMotion() ? 0 : 400,
      });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [focusRequest, flow]);

  // ---------- Acciones ----------

  const undo = useCallback(() => (history ? history.undo() : store.undo()), [history, store]);
  const redo = useCallback(() => (history ? history.redo() : store.redo()), [history, store]);

  const removeWithUndo = useCallback(
    (elementIds: readonly string[], connectorIds: readonly string[] = []) => {
      // Los nodos de un paso vinculado no se borran: el vínculo queda huérfano en Pendientes (docs/12 §10.13).
      const hadAutomation = elementIds.some((id) => {
        const status = steps?.getStatus(id)?.status;
        return status !== undefined && status !== 'automationRequested';
      });
      const removed = store.remove({ elementIds, connectorIds });
      if (removed === 0) return;
      const message = hadAutomation
        ? t('conversion.toast.deletedBound')
        : removed === 1
          ? t('board.toast.deletedOne')
          : t('board.toast.deletedMany', { count: removed });
      showToast(message, {
        action: boardUndoToastAction({ store, history, label: t('board.toast.undo'), showToast }),
      });
    },
    [store, showToast, steps, history],
  );

  const viewportCenter = useCallback((): Point => {
    const rect = wrapperRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return flow.screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
  }, [flow]);

  const addElement = useCallback(
    (kind: NewElementKind, at?: Point) => {
      const current = store.getSnapshot();
      const center = cascadePoint(at ?? viewportCenter(), current.elements);
      let element = createElement(kind, { id: newId(), center, frameTitle: t('board.frame.defaultTitle') });

      // Lo que se crea dentro de un proceso queda adentro del proceso.
      if (element.kind !== 'frame') {
        const frame = findFrameAt(center, current.elements);
        if (frame) {
          element = {
            ...element,
            frameId: frame.id,
            geometry: {
              ...element.geometry,
              x: element.geometry.x - frame.geometry.x,
              y: element.geometry.y - frame.geometry.y,
            },
          };
        }
      }

      pendingSelection.current = new Set([element.id]);
      store.addElements([element]);
      setEditingId(element.id);
    },
    [store, viewportCenter],
  );

  const connect = useCallback(
    (from: string, to: string, fromSide?: ElementSide, toSide?: ElementSide) => {
      const current = store.getSnapshot();
      const source = current.elementsById.get(from);
      const target = current.elementsById.get(to);
      if (!source || !target) return;
      const sides =
        fromSide && toSide
          ? { fromSide, toSide }
          : facingSides(
              absoluteRect(source, current.elementsById),
              absoluteRect(target, current.elementsById),
            );
      store.addConnector({ from, to, ...sides });
    },
    [store],
  );

  /** Al soltar, cada elemento queda dentro del proceso (marco) sobre el que cayó, o suelto. */
  const commitDrag = useCallback(
    (dragged: readonly BoardNode[]) => {
      const current = store.getSnapshot();
      const draggedIds = new Set(dragged.map((node) => node.id));
      const updates: GeometryUpdate[] = [];

      for (const node of dragged) {
        const element = current.elementsById.get(node.id);
        if (!element) continue;

        if (element.kind === 'frame' || (node.parentId && draggedIds.has(node.parentId))) {
          updates.push({
            id: node.id,
            x: node.position.x,
            y: node.position.y,
            frameId: node.parentId ?? null,
          });
          continue;
        }

        const absolute = flow.getInternalNode(node.id)?.internals.positionAbsolute ?? node.position;
        const center = {
          x: absolute.x + element.geometry.width / 2,
          y: absolute.y + element.geometry.height / 2,
        };
        const frame = findFrameAt(center, current.elements);
        updates.push(
          frame
            ? {
                id: node.id,
                x: absolute.x - frame.geometry.x,
                y: absolute.y - frame.geometry.y,
                frameId: frame.id,
              }
            : { id: node.id, x: absolute.x, y: absolute.y, frameId: null },
        );
      }
      store.applyGeometry(updates);
    },
    [store, flow],
  );

  const ui = useMemo<BoardUi>(
    () => ({
      editingId,
      connectFromId,
      startEditing: setEditingId,
      stopEditing: () => setEditingId(null),
      commitText: (id, text) => store.setElementText(id, text),
      setColor: (id, color: StickyColor) => store.setStickyColor(id, color),
      resize: (id, rect: Rect) => {
        const element = store.getElement(id);
        if (!element) return;
        const frameId = element.kind === 'frame' ? null : (element.frameId ?? null);
        const updates: GeometryUpdate[] = [{ id, ...rect, frameId }];
        // Al redimensionar un proceso desde la izquierda o arriba, su contenido se acomoda: se guarda también.
        if (element.kind === 'frame') {
          for (const node of nodesRef.current) {
            if (node.parentId === id)
              updates.push({ id: node.id, x: node.position.x, y: node.position.y, frameId: id });
          }
        }
        store.applyGeometry(updates);
      },
      remove: (id) => removeWithUndo([id]),
      startConnecting: (id) => setConnectFromId((current) => (current === id ? null : id)),
      steps,
      requestAutomation: (id, note) => {
        steps?.closeAutomationRequest();
        if (!store.requestAutomation(id, note)) return;
        showToast(t('conversion.toast.requested'), {
          tone: 'success',
          action: boardUndoToastAction({ store, history, label: t('conversion.toast.undo'), showToast }),
        });
      },
      cancelAutomationRequest: (id) => {
        if (!store.cancelAutomationRequest(id)) return;
        showToast(t('conversion.toast.requestRemoved'), {
          action: boardUndoToastAction({ store, history, label: t('conversion.toast.undo'), showToast }),
        });
      },
      notifyOutsideFrame: () => showToast(t('conversion.outsideFrame')),
    }),
    [editingId, connectFromId, store, removeWithUndo, steps, showToast, history],
  );

  // ---------- Eventos del lienzo ----------

  const onNodesChange = useCallback((changes: NodeChangeset<BoardNode>) => {
    setNodes((current) => changes.applyTo(current));
  }, []);

  const onEdgesChange = useCallback((changes: EdgeChangeset<BoardEdge>) => {
    setEdges((current) => changes.applyTo(current));
  }, []);

  const onConnect = useCallback(
    (connection: Connection) => {
      const fromSide = isElementSide(connection.sourceHandle) ? connection.sourceHandle : undefined;
      const toSide = isElementSide(connection.targetHandle) ? connection.targetHandle : undefined;
      connect(connection.source, connection.target, fromSide, toSide);
    },
    [connect],
  );

  const onSelectionChange = useCallback(
    ({ nodes: selected }: OnSelectionChangeParams<BoardNode, BoardEdge>) => {
      notifySelection?.(selected.map((node) => node.id));
      if (!connectFromId) return;
      const [target] = selected;
      if (selected.length !== 1 || !target || target.id === connectFromId) return;
      connect(connectFromId, target.id);
      setConnectFromId(null);
    },
    [connectFromId, connect, notifySelection],
  );

  const handleDoubleClick = (event: ReactMouseEvent) => {
    if (!(event.target instanceof HTMLElement) || !event.target.classList.contains('react-flow__pane'))
      return;
    addElement('sticky', flow.screenToFlowPosition({ x: event.clientX, y: event.clientY }));
  };

  // Atajos: solo si el foco está en el lienzo (o en ningún lado), nunca mientras se escribe.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isEditableTarget(event.target)) return;
      const inCanvas =
        event.target === document.body ||
        (event.target instanceof Node && wrapperRef.current?.contains(event.target) === true);
      if (!inCanvas) return;

      const key = event.key.toLowerCase();
      const withModifier = event.ctrlKey || event.metaKey;
      if (withModifier && key === 'z' && !event.shiftKey) {
        event.preventDefault();
        undo();
        return;
      }
      if (withModifier && (key === 'y' || (key === 'z' && event.shiftKey))) {
        event.preventDefault();
        redo();
        return;
      }
      if (withModifier || event.altKey) return;

      if (event.key === 'Escape' && connectFromId) {
        setConnectFromId(null);
        return;
      }
      if (event.key === 'Enter' || event.key === 'F2') {
        const selected = nodesRef.current.filter((node) => node.selected);
        const [only] = selected;
        if (selected.length === 1 && only) {
          event.preventDefault();
          setEditingId(only.id);
        }
        return;
      }
      const tool = TOOL_SHORTCUTS[key];
      if (tool) {
        event.preventDefault();
        addElement(tool);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo, addElement, connectFromId]);

  const isEmpty = snapshot.elements.length === 0;

  return (
    <BoardUiContext value={ui}>
      <div ref={wrapperRef} className="h-full w-full" onDoubleClick={handleDoubleClick}>
        <ReactFlow<BoardNode, BoardEdge>
          nodes={nodes}
          edges={edges}
          nodeTypes={boardNodeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onDelete={({ nodes: removedNodes, edges: removedEdges }) =>
            removeWithUndo(
              removedNodes.map((node) => node.id),
              removedEdges.map((edge) => edge.id),
            )
          }
          onNodeDragStop={(_, __, dragged) => commitDrag(dragged)}
          onSelectionDragStop={(_, dragged) => commitDrag(dragged)}
          onNodeDoubleClick={(_, node) => setEditingId(node.id)}
          onSelectionChange={onSelectionChange}
          onPaneClick={() => setConnectFromId(null)}
          onMoveEnd={(_, viewport) => onViewportChange?.(viewport)}
          {...(initialViewport ? { defaultViewport: initialViewport } : {})}
          connectionMode={ConnectionMode.Loose}
          deleteKeyCode={['Backspace', 'Delete']}
          zoomOnDoubleClick={false}
          elevateNodesOnSelect={false}
          minZoom={0.1}
          maxZoom={2.5}
          forceColorMode="light"
          ariaLabelConfig={canvasAriaLabels}
          aria-label={t('board.ariaLabel')}
          className={cx(connectFromId && 'nf-connect-mode')}
        >
          <Background variant={BackgroundVariant.Dots} gap={16} size={1.5} />
          <Controls showInteractive={false} position="bottom-left" />
          <MiniMap<BoardNode>
            position="bottom-right"
            pannable
            zoomable
            nodeColor={(node) => MINIMAP_COLORS[node.data.element.kind]}
            nodeStrokeColor="var(--canvas-stroke)"
          />

          <Panel position="center-left">
            <BoardToolbar
              canUndo={history ? history.canUndo : snapshot.canUndo}
              canRedo={history ? history.canRedo : snapshot.canRedo}
              onAdd={addElement}
              onUndo={undo}
              onRedo={redo}
            />
          </Panel>

          {connectFromId && (
            <Panel position="top-center">
              <div
                role="status"
                className="nf-enter flex items-center gap-2 rounded-lg border border-border bg-surface py-1.5 pr-1.5 pl-3 text-sm text-foreground shadow-raised"
              >
                {t('board.connect.hint')}
                <IconButton
                  size="sm"
                  label={t('toast.dismiss')}
                  icon={<X size={16} />}
                  onClick={() => setConnectFromId(null)}
                />
              </div>
            </Panel>
          )}
        </ReactFlow>

        {isEmpty && (
          <EmptyBoardHint onAddSticky={() => addElement('sticky')} onOpenAssistant={onOpenAssistant} />
        )}
      </div>
    </BoardUiContext>
  );
}

/** Notas de muestra del estado vacío: anticipan lo que se puede hacer en el tablero. */
const SAMPLE_NOTES: ReadonlyArray<{ color: string; rotate: number; x: number; y: number }> = [
  { color: 'var(--sticky-yellow)', rotate: -6, x: 0, y: 10 },
  { color: 'var(--sticky-pink)', rotate: 4, x: 74, y: 0 },
  { color: 'var(--sticky-blue)', rotate: -2, x: 148, y: 14 },
];

function EmptyBoardHint({
  onAddSticky,
  onOpenAssistant,
}: {
  onAddSticky: () => void;
  onOpenAssistant: () => void;
}) {
  return (
    <div className="pointer-events-none absolute inset-0 z-(--z-index-canvas-ui) grid place-items-center p-6">
      <div className="nf-pop pointer-events-auto w-full max-w-md overflow-hidden rounded-2xl border border-border bg-surface text-center text-foreground shadow-overlay">
        <div aria-hidden="true" className="bg-brand-wash relative h-32 border-b border-border">
          <div className="absolute top-7 left-1/2 h-20 w-[212px] -translate-x-1/2">
            <svg className="absolute inset-0 overflow-visible" viewBox="0 0 212 80" fill="none">
              <path
                className="nf-draw"
                d="M 46 40 C 60 20, 90 20, 110 36"
                stroke="var(--canvas-stroke)"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <path
                className="nf-draw"
                d="M 120 36 C 140 50, 160 50, 176 40"
                stroke="var(--canvas-stroke)"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            {SAMPLE_NOTES.map((note, index) => (
              <span
                key={note.color}
                className="nf-stagger absolute h-14 w-16 rounded-sm shadow-sticky"
                style={{
                  background: note.color,
                  left: note.x,
                  top: note.y,
                  rotate: `${note.rotate}deg`,
                  ['--i' as string]: index + 1,
                }}
              />
            ))}
          </div>
        </div>
        <div className="p-6">
          <h2 className="text-xl font-bold tracking-tight">{t('board.empty.title')}</h2>
          <p className="mt-2 text-muted-foreground">{t('board.empty.body')}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Button
              variant="secondary"
              icon={<StickyNote aria-hidden="true" size={18} />}
              onClick={onAddSticky}
            >
              {t('board.empty.addSticky')}
            </Button>
            <Button icon={<MessagesSquare aria-hidden="true" size={18} />} onClick={onOpenAssistant}>
              {t('board.empty.openAssistant')}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Lados enfrentados entre dos elementos, para que la flecha salga hacia donde está el otro. */
function facingSides(source: Rect, target: Rect): { fromSide: ElementSide; toSide: ElementSide } {
  const dx = target.x + target.width / 2 - (source.x + source.width / 2);
  const dy = target.y + target.height / 2 - (source.y + source.height / 2);
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? { fromSide: 'right', toSide: 'left' } : { fromSide: 'left', toSide: 'right' };
  }
  return dy >= 0 ? { fromSide: 'bottom', toSide: 'top' } : { fromSide: 'top', toSide: 'bottom' };
}
