import type {
  CatalogIndex,
  DiagnosticFix,
  EdgeId,
  NodeId,
  ParameterPath,
  ProcessId,
} from '@nodeinfinite/contracts';
import { suggestEdgesFromConnectors } from '@nodeinfinite/flow-rules';
import { ReactFlowProvider, useReactFlow, type Viewport } from '@xyflow/react';
import { CircleX, Loader2, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { useToast } from '../../components/ui/toast';
import { undoToastAction } from '../../components/ui/undo-toast-action';
import { t } from '../../i18n/t';
import { isEditableTarget, prefersReducedMotion } from '../../shared/dom';
import { usePresence } from '../../shared/use-presence';
import { ConvertElementDialog, useBoardConversion, type ConversionHistory } from '../board/conversion';
import type { BoardStore } from '../board/model/board-store';
import { useBoardSnapshot } from '../board/use-board';
import {
  applyDiagnosticFix,
  bindingLabels as computeBindingLabels,
  elementLabel,
  processSteps,
  useFlowDocument,
  useFlowSnapshot,
  type FlowSnapshot,
  type FlowStore,
} from '../flow-document';
import { useNodeCatalog } from '../node-catalog';
import { FlowActions } from './actions/FlowActions';
import { FlowCanvas, type FlowFocusRequest } from './canvas/FlowCanvas';
import { NodeInspector, SelectionSummary, type InspectorFocus } from './inspector/NodeInspector';
import { buildBoardContext } from './model/board-context';
import { addNodeFromPalette, deleteWithUndo, describeCommandFailure } from './model/canvas-commands';
import { FlowValidationService, useFlowValidation } from './model/flow-validation-service';
import { computePendingItems } from './model/pending-items';
import { ConnectionsDialog, type ConnectionsTab } from './palette/ConnectionsDialog';
import { NodePalette } from './palette/NodePalette';
import type { PaletteRequest, PaletteResult } from './palette/palette-model';
import { DiagnosticsPanel, type DiagnosticsTab } from './panel/DiagnosticsPanel';

export type TechnicalViewProps = {
  /** Ya resuelto y existente en el tablero. */
  processId: ProcessId;
  boardStore: BoardStore;
  focusNodeId: NodeId | null;
  readOnly: boolean;
  topBarSlot: HTMLElement | null;
  initialViewport: Viewport | null;
  onViewportChange: (viewport: Viewport) => void;
  /** La URL se actualiza con replace. */
  onSelectNode: (nodeId: NodeId | null) => void;
  onShowInBoard: (elementId: string) => void;
  onGoToBoard: () => void;
};

const INSPECTOR_EXIT_MS = 200;
/** Desde Pendientes, la conversión queda en la historia del editor técnico. */
const FLOW_EDITOR_CONVERSION: ConversionHistory = { surface: 'flowEditor' };
const CAMERA_MS = 400;

/** El aviso de que no hay disco se muestra una vez por sesión, no cada vez que se abre un proceso. */
let storageWarningShown = false;

function cameraDuration(): number {
  return prefersReducedMotion() ? 0 : CAMERA_MS;
}

/**
 * La vista técnica de un proceso (docs/12-vista-tecnica.md §9.10, §10.2 y §10.8). Tiene su propio ReactFlowProvider
 * (el tablero tiene el suyo) y se monta con `key={processId}`: cambiar de proceso empieza de cero.
 */
export function TechnicalView(props: TechnicalViewProps) {
  return (
    <ReactFlowProvider>
      <TechnicalViewContent {...props} />
    </ReactFlowProvider>
  );
}

function TechnicalViewContent(props: TechnicalViewProps) {
  const { processId, boardStore } = props;
  const catalogState = useNodeCatalog();
  const { store, status } = useFlowDocument(processId);
  const board = useBoardSnapshot(boardStore);
  const showToast = useToast();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const frame = board.elementsById.get(processId);
  const processName = frame ? elementLabel(frame) : t('ui.flow.unnamedProcess');

  // Al entrar a la vista, el foco va a su encabezado (los lectores de pantalla anuncian dónde se está).
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (status !== 'unavailable' || storageWarningShown) return;
    storageWarningShown = true;
    showToast(t('workspace.storageUnavailable'), { tone: 'warning' });
  }, [status, showToast]);

  let content;
  if (catalogState.status === 'error') {
    content = (
      <div className="grid h-full place-items-center">
        <EmptyState
          icon={CircleX}
          tone="error"
          title={t('workspace.catalogError.title')}
          body={t('workspace.catalogError.body')}
          actions={<Button onClick={catalogState.retry}>{t('workspace.retry')}</Button>}
        />
      </div>
    );
  } else if (catalogState.status === 'loading' || status === 'loading') {
    content = (
      <div role="status" className="grid h-full place-items-center text-muted-foreground">
        <span className="flex items-center gap-2">
          <Loader2 aria-hidden="true" size={18} className="animate-spin" />
          {t('workspace.loading')}
        </span>
      </div>
    );
  } else {
    content = (
      <TechnicalEditor {...props} store={store} catalog={catalogState.catalog} processName={processName} />
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <h1 ref={headingRef} tabIndex={-1} className="sr-only">
        {t('workspace.heading', { name: processName })}
      </h1>
      {content}
    </div>
  );
}

type InitialFocus = { readonly select: NodeId; readonly frame: readonly NodeId[] };

/** Si el nodo de la ruta está vinculado, se encuadran todos los nodos de su vínculo y se selecciona ese. */
function initialFocusFor(snapshot: FlowSnapshot, nodeId: NodeId | null): InitialFocus | null {
  if (nodeId === null || !snapshot.nodesById.has(nodeId)) return null;
  const binding = snapshot.bindingByNodeId.get(nodeId);
  const frame = binding ? binding.nodeIds.filter((id) => snapshot.nodesById.has(id)) : [nodeId];
  return { select: nodeId, frame: frame.length > 0 ? frame : [nodeId] };
}

type ConnectionsRequest = { readonly nodeId: NodeId; readonly port?: string; readonly tab?: ConnectionsTab };

type EditorProps = TechnicalViewProps & { store: FlowStore; catalog: CatalogIndex; processName: string };

function TechnicalEditor({
  processId,
  boardStore,
  focusNodeId,
  readOnly: narrowScreen,
  topBarSlot,
  initialViewport,
  onViewportChange,
  onSelectNode,
  onShowInBoard,
  onGoToBoard,
  store,
  catalog,
  processName,
}: EditorProps) {
  const flow = useReactFlow();
  const showToast = useToast();
  const snapshot = useFlowSnapshot(store);
  const board = useBoardSnapshot(boardStore);
  const readOnly = narrowScreen || snapshot.readOnly;
  const canvasRef = useRef<HTMLDivElement>(null);
  const conversion = useBoardConversion();

  // La validación vive lo que vive la vista: escucha desde el efecto (start) hasta su limpieza (dispose), así una
  // instancia descartada por el montaje doble de StrictMode nunca queda suscrita.
  const [service] = useState(
    () =>
      new FlowValidationService({
        store,
        catalog,
        getBoardContext: () => buildBoardContext(boardStore.getSnapshot(), processId),
      }),
  );
  useEffect(() => {
    service.start();
    const unsubscribe = boardStore.subscribe(() => service.refresh());
    return () => {
      unsubscribe();
      service.dispose();
    };
  }, [service, boardStore]);
  const validation = useFlowValidation(service);

  const [initial] = useState(() => initialFocusFor(store.getSnapshot(), focusNodeId));
  const [selectedNodeIds, setSelectedNodeIds] = useState<readonly NodeId[]>(() =>
    initial ? [initial.select] : [],
  );
  const [focusRequest, setFocusRequest] = useState<FlowFocusRequest | null>(() =>
    initial ? { nodeIds: initial.frame, select: false, nonce: 1 } : null,
  );
  const [inspectorOpen, setInspectorOpen] = useState(initial !== null);
  const [inspectorNodeId, setInspectorNodeId] = useState<NodeId | null>(initial?.select ?? null);
  const [inspectorFocus, setInspectorFocus] = useState<InspectorFocus | null>(null);
  const [panel, setPanel] = useState<{ expanded: boolean; tab: DiagnosticsTab }>({
    expanded: false,
    tab: 'problems',
  });
  const [palette, setPalette] = useState<PaletteRequest | null>(null);
  const [connections, setConnections] = useState<ConnectionsRequest | null>(null);

  const inspectorVisible = inspectorOpen && selectedNodeIds.length === 1 && inspectorNodeId !== null;
  const presence = usePresence(inspectorVisible, INSPECTOR_EXIT_MS);

  // «Mirá acá» sobre el nodo al que se llegó desde el tablero.
  useEffect(() => {
    if (initial === null) return;
    const timer = window.setTimeout(() => {
      canvasRef.current
        ?.querySelector<HTMLElement>(`.react-flow__node[data-id="${initial.select}"]`)
        ?.classList.add('nf-attention');
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initial]);

  // ---------- Selección, inspector y cámara ----------

  const changeSelection = useCallback(
    (ids: readonly NodeId[]) => {
      setSelectedNodeIds(ids);
      const [only] = ids;
      if (ids.length === 1 && only !== undefined) setInspectorNodeId(only);
      onSelectNode(ids.length === 1 && only !== undefined ? only : null);
    },
    [onSelectNode],
  );

  const openInspector = useCallback(
    (nodeId: NodeId) => {
      changeSelection([nodeId]);
      setInspectorOpen(true);
    },
    [changeSelection],
  );

  const focusNodes = useCallback(
    (nodeIds: readonly NodeId[]) => {
      changeSelection(nodeIds);
      setFocusRequest({ nodeIds, select: true, nonce: Date.now() });
    },
    [changeSelection],
  );

  const nodeElement = (nodeId: NodeId) =>
    canvasRef.current?.querySelector<HTMLElement>(`.react-flow__node[data-id="${nodeId}"]`) ?? null;

  const closeInspector = () => {
    setInspectorOpen(false);
    if (inspectorNodeId !== null) nodeElement(inspectorNodeId)?.focus({ preventScroll: true });
  };

  const frameNodes = (nodeIds: readonly NodeId[]) =>
    void flow.fitView({
      nodes: nodeIds.map((id) => ({ id })),
      padding: 0.3,
      maxZoom: 1,
      duration: cameraDuration(),
    });

  const viewCenter = () => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return flow.screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
  };

  const requestPalette = useCallback(
    (request: PaletteRequest) => {
      if (!readOnly) setPalette(request);
    },
    [readOnly],
  );

  // Ctrl/Cmd+K en toda la vista técnica, fuera de campos y diálogos. El lienzo maneja el suyo antes (preventDefault).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k')
        return;
      if (isEditableTarget(event.target)) return;
      if (event.target instanceof Element && event.target.closest('[role="dialog"]')) return;
      event.preventDefault();
      requestPalette({ kind: 'add' });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [requestPalette]);

  // ---------- Derivados ----------

  const pending = useMemo(
    () => computePendingItems({ board, flow: snapshot, processId, validation }),
    [board, snapshot, processId, validation],
  );
  const labels = useMemo(() => computeBindingLabels(board, snapshot), [board, snapshot]);
  const unboundSteps = useMemo(() => {
    const bound = new Set(snapshot.definition.bindings.map((binding) => binding.elementId));
    return processSteps(board, processId, bound)
      .filter((element) => !bound.has(element.id))
      .map((element) => ({ id: element.id, label: elementLabel(element) }));
  }, [board, snapshot, processId]);
  const inspectedBinding =
    inspectorNodeId === null ? undefined : snapshot.bindingByNodeId.get(inspectorNodeId);
  const inspectorBoard = useMemo(
    () => ({
      label: (elementId: string) => {
        const element = board.elementsById.get(elementId);
        return element ? elementLabel(element) : undefined;
      },
      unboundSteps,
      suggestedEdges: inspectedBinding
        ? suggestEdgesFromConnectors({
            elementId: inspectedBinding.elementId,
            connectors: board.connectors,
            definition: snapshot.definition,
            catalog,
          })
        : [],
    }),
    [board, unboundSteps, inspectedBinding, snapshot, catalog],
  );
  const hasTrigger = snapshot.definition.nodes.some(
    (node) => catalog.getNodeType(node.type, node.typeVersion)?.category === 'trigger',
  );

  // ---------- Acciones ----------

  const deleteNodes = (nodeIds: readonly NodeId[]) => {
    if (readOnly) return;
    const removed = deleteWithUndo(store, { nodeIds, edgeIds: [] }, showToast, { bindingLabels: labels });
    if (removed.removedNodes > 0) changeSelection(selectedNodeIds.filter((id) => !nodeIds.includes(id)));
  };

  const choosePalette = (result: PaletteResult) => {
    if (palette === null) return;
    if (result.kind === 'goToNode') {
      setPalette(null);
      focusNodes([result.nodeId]);
      return;
    }
    if (result.kind === 'action') {
      setPalette(null);
      if (result.action === 'fitView')
        void flow.fitView({ padding: 0.2, maxZoom: 1, duration: cameraDuration() });
      else if (result.action === 'showProblems') setPanel({ expanded: true, tab: 'problems' });
      else if (result.action === 'goToBoard') onGoToBoard();
      else {
        const [only] = selectedNodeIds;
        if (selectedNodeIds.length === 1 && only !== undefined)
          setConnections({ nodeId: only, tab: 'connect' });
      }
      return;
    }
    const added = addNodeFromPalette(store, catalog, result.nodeType, palette, {
      selectedNodeIds,
      viewCenter: viewCenter(),
    });
    if (!added.ok) {
      showToast(describeCommandFailure(added.error), { tone: 'warning' });
      return;
    }
    const { nodeId } = added.value;
    const step = store.latestStep('flowEditor');
    setPalette(null);
    focusNodes([nodeId]);
    setInspectorOpen(true);
    showToast(t('flowEditor.toast.nodeAdded', { label: result.nodeType.display.name }), {
      action: undoToastAction(t('flowEditor.toast.undo'), () => store.undoStep(step), showToast),
    });
  };

  const goToProblem = (nodeId: NodeId, parameterPath?: ParameterPath) => {
    if (!snapshot.nodesById.has(nodeId)) return;
    if (parameterPath === undefined) {
      focusNodes([nodeId]);
      setInspectorOpen(true);
      return;
    }
    // El foco va al campo del inspector, no al nodo: se encuadra sin pedirle foco al lienzo.
    changeSelection([nodeId]);
    setInspectorOpen(true);
    setInspectorFocus({ parameterPath, nonce: Date.now() });
    frameNodes([nodeId]);
  };

  const goToEdge = (edgeId: EdgeId) => {
    const edge = snapshot.edgesById.get(edgeId);
    if (!edge) return;
    changeSelection([edge.source.nodeId]);
    frameNodes([edge.source.nodeId, edge.target.nodeId]);
  };

  const applyFix = (fix: DiagnosticFix) => {
    if (fix.kind === 'addTrigger') {
      requestPalette({ kind: 'addTrigger' });
      return;
    }
    if (fix.kind === 'editKey') {
      // La clave se cambia en el inspector: se abre y se enfoca su botón «Cambiar la clave».
      const node = snapshot.nodesById.get(fix.nodeId);
      if (!node) return;
      openInspector(fix.nodeId);
      window.setTimeout(() => {
        document
          .querySelector<HTMLElement>(`[aria-label="${t('inspector.key.changeAria', { key: node.key })}"]`)
          ?.focus();
      }, 0);
      return;
    }
    if (readOnly) return;
    if (applyDiagnosticFix(store, fix, 'flowEditor')) {
      const step = store.latestStep('flowEditor');
      showToast(t('workspace.toast.fixApplied'), {
        tone: 'success',
        action: undoToastAction(t('flowEditor.toast.undo'), () => store.undoStep(step), showToast),
      });
    } else {
      showToast(t('workspace.toast.fixFailed'), { tone: 'warning' });
    }
  };

  const showConverted = (nodeId: NodeId) => {
    focusNodes([nodeId]);
    setInspectorOpen(true);
  };

  return (
    <>
      {snapshot.readOnly ? (
        <Banner text={t('workspace.newerVersion')} />
      ) : (
        narrowScreen && <Banner text={t('workspace.readOnlyBanner')} />
      )}
      <div className="relative flex min-h-0 flex-1">
        <div ref={canvasRef} className="relative min-w-0 flex-1">
          <FlowCanvas
            store={store}
            catalog={catalog}
            validation={service}
            bindingLabels={labels}
            selectedNodeIds={selectedNodeIds}
            focusRequest={focusRequest}
            readOnly={readOnly}
            hasConvertibleSteps={unboundSteps.length > 0}
            initialViewport={initialViewport}
            onViewportChange={onViewportChange}
            onSelectionChange={changeSelection}
            onOpenInspector={openInspector}
            onOpenConnections={(nodeId, port) =>
              setConnections({ nodeId, ...(port !== undefined && { port }) })
            }
            onShowInBoard={onShowInBoard}
            onRequestPalette={requestPalette}
            onConvertFromBoard={onGoToBoard}
            processName={processName}
          />
        </div>
        {selectedNodeIds.length > 1 ? (
          <div className="absolute inset-y-0 right-0 z-(--z-index-panel) w-96 max-w-full border-l border-border bg-surface xl:static xl:z-auto">
            <SelectionSummary
              count={selectedNodeIds.length}
              readOnly={readOnly}
              onDelete={() => deleteNodes(selectedNodeIds)}
              onClear={() => changeSelection([])}
            />
          </div>
        ) : (
          presence.mounted &&
          inspectorNodeId !== null && (
            // Desde 1280 px empuja al lienzo; entre 1024 y 1279 px se superpone (docs/12 §10.2).
            <div className="absolute inset-y-0 right-0 z-(--z-index-panel) max-w-full shadow-overlay xl:static xl:z-auto xl:shadow-none">
              <NodeInspector
                presence={presence.state}
                store={store}
                catalog={catalog}
                validation={validation}
                nodeId={inspectorNodeId}
                board={inspectorBoard}
                focus={inspectorFocus}
                readOnly={readOnly}
                onClose={closeInspector}
                onShowInBoard={onShowInBoard}
                onDeleteNode={(nodeId) => deleteNodes([nodeId])}
                onOpenConnections={(nodeId) => setConnections({ nodeId })}
              />
            </div>
          )
        )}
      </div>
      <DiagnosticsPanel
        snapshot={snapshot}
        catalog={catalog}
        validation={validation}
        pending={pending}
        expanded={panel.expanded}
        tab={panel.tab}
        onExpandedChange={(expanded) => setPanel((current) => ({ ...current, expanded }))}
        onTabChange={(tab) => setPanel((current) => ({ ...current, tab }))}
        onGoToNode={goToProblem}
        onGoToEdge={goToEdge}
        onApplyFix={applyFix}
        onShowInBoard={onShowInBoard}
        onConvertElement={conversion.start}
        onOpenConnections={(nodeId) => setConnections({ nodeId })}
      />

      {palette && (
        <NodePalette
          request={palette}
          catalog={catalog}
          nodes={snapshot.definition.nodes}
          hasTrigger={hasTrigger}
          onChoose={choosePalette}
          onClose={() => setPalette(null)}
        />
      )}
      {connections && (
        <ConnectionsDialog
          store={store}
          catalog={catalog}
          nodeId={connections.nodeId}
          {...(connections.port !== undefined && { initialPort: connections.port })}
          {...(connections.tab !== undefined && { initialTab: connections.tab })}
          onClose={() => setConnections(null)}
        />
      )}
      {conversion.elementId !== null && (
        <ConvertElementDialog
          elementId={conversion.elementId}
          processId={processId}
          board={board}
          catalog={catalog}
          history={FLOW_EDITOR_CONVERSION}
          onClose={conversion.close}
          onShowInTechnicalView={(_, nodeId) => showConverted(nodeId)}
        />
      )}
      {topBarSlot &&
        createPortal(
          <FlowActions
            errorCount={validation.errorCount}
            warningCount={validation.warningCount}
            onShowProblems={() => setPanel({ expanded: true, tab: 'problems' })}
          />,
          topBarSlot,
        )}
    </>
  );
}

function Banner({ text }: { text: string }) {
  return (
    <p className="flex shrink-0 items-center gap-2 border-b border-border bg-warning-tint px-4 py-2 text-sm text-foreground">
      <TriangleAlert aria-hidden="true" size={16} className="shrink-0 text-warning" />
      {text}
    </p>
  );
}
