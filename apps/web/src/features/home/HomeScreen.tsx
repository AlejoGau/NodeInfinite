import type { BusinessProfile, NodeId, ProcessDraft, ProcessId } from '@nodeinfinite/contracts';
import { ReactFlowProvider, type Viewport } from '@xyflow/react';
import { ArrowLeft, Loader2, MonitorSmartphone, SearchX } from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

import type { Route } from '../../app/navigation';
import { useRoute } from '../../app/use-route';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { useToast } from '../../components/ui/toast';
import { industryLabels } from '../../i18n/es';
import { t } from '../../i18n/t';
import { newId } from '../../shared/ids';
import { readString, writeString } from '../../shared/local-storage';
import { UndoCoordinator } from '../../shared/undo-coordinator';
import { useMediaQuery } from '../../shared/use-media-query';
import { usePresence } from '../../shared/use-presence';
import { AssistantPanel } from '../assistant/AssistantPanel';
import { AssistantWithFallback } from '../assistant/assistant-with-fallback';
import { BasicAssistant } from '../assistant/basic/basic-assistant';
import { OllamaAssistant } from '../assistant/local-ai/ollama-assistant';
import { useAssistantConversation } from '../assistant/use-assistant-conversation';
import { LOCAL_AI_BASE_URL, useLocalModel } from '../assistant/use-local-model';
import { BoardCanvas, type FocusRequest } from '../board/canvas/BoardCanvas';
import { boardUndoToastAction } from '../board/canvas/board-undo-toast';
import {
  ConvertElementDialog,
  StepStatusStore,
  useBoardConversion,
  type BoardHistory,
  type BoardStepsApi,
  type ConversionHistory,
} from '../board/conversion';
import { findFreeOrigin } from '../board/model/geometry';
import { layoutProcessDraft, type ProcessLayout } from '../board/model/process-layout';
import type { BoardSnapshot } from '../board/model/board-store';
import { useBoardSnapshot, useLocalBoardStore } from '../board/use-board';
import {
  elementLabel,
  FlowDocumentRegistry,
  FlowRegistryProvider,
  indexedDbFlowPersistence,
  type FlowPersistenceFactory,
} from '../flow-document';
import {
  localNodeCatalogSource,
  NodeCatalogProvider,
  useNodeCatalog,
  type NodeCatalogSource,
} from '../node-catalog';
import {
  StarterChoiceDialog,
  useStarterTemplateOffer,
  type StarterChoice,
  type StarterTemplateListener,
} from '../starter-templates';
import { NoProcessesState } from './NoProcessesState';
import { chooseProcess, listProcesses, processOfElement } from './process-list';
import { ProcessSelector } from './ProcessSelector';
import { StepPanel } from './StepPanel';
import { sameStepPanelTarget, stepPanelTargetFor, type StepPanelTarget } from './step-panel-target';
import { TopBar } from './TopBar';

/** Por ahora hay un solo espacio de trabajo, local. Con cuentas, cada organización tendrá los suyos. */
const LOCAL_WORKSPACE_ID = 'local';
const ASSISTANT_OPEN_KEY = 'nodeinfinite.assistant.open';
const LAST_PROCESS_KEY = 'nodeinfinite.flow.lastProcessId';
const PANEL_EXIT_MS = 200;
const BOARD_VIEWPORT_KEY = 'board';

// La lógica (lienzo de nodos, inspector y expresiones) se descarga recién cuando se abre: en grande o en el panel.
const TechnicalView = lazy(() =>
  import('../flow-editor/TechnicalView').then((module) => ({ default: module.TechnicalView })),
);
const StepLogic = lazy(() =>
  import('../flow-editor/step-panel/StepLogic').then((module) => ({ default: module.StepLogic })),
);

function industryOf(profile: BusinessProfile): string | undefined {
  if (profile.industry === 'other') return profile.industryOther;
  return profile.industry ? industryLabels[profile.industry] : undefined;
}

type HomeScreenProps = {
  profile: BusinessProfile;
  /** Para los tests: por defecto, el catálogo generado por nodes-core y el disco del navegador. */
  catalogSource?: NodeCatalogSource;
  flowPersistence?: FlowPersistenceFactory;
  /**
   * Punto de extensión para medir la plantilla de arranque (qué camino se elige, si el ejemplo se edita o se borra).
   * Por ahora nadie lo usa: la app no envía estos datos a ningún lado.
   */
  onStarterTemplateEvent?: StarterTemplateListener | undefined;
};

/**
 * La pantalla de trabajo (ADR-0017): el tablero, con el asistente y el panel del paso a la derecha. La vista técnica
 * a pantalla completa («Abrir en grande», /p/:id/flow) comparte con el panel el registro de flujos y el catálogo.
 */
export function HomeScreen({
  profile,
  catalogSource = localNodeCatalogSource,
  flowPersistence = indexedDbFlowPersistence,
  onStarterTemplateEvent,
}: HomeScreenProps) {
  const [registry] = useState(() => new FlowDocumentRegistry({ persistence: flowPersistence }));
  return (
    <NodeCatalogProvider source={catalogSource}>
      <FlowRegistryProvider registry={registry}>
        <Workspace profile={profile} registry={registry} onStarterTemplateEvent={onStarterTemplateEvent} />
      </FlowRegistryProvider>
    </NodeCatalogProvider>
  );
}

/** Qué encuadrar en el tablero al llegar por la ruta: el elemento (seleccionado) o el marco del proceso. */
function boardFocusFor(route: Route, nonce: number): FocusRequest | null {
  if (route.view !== 'board' || route.processId === null) return null;
  return route.elementId === null
    ? { elementId: route.processId, nonce }
    : { elementId: route.elementId, nonce, select: true };
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

/** El paso del tablero vinculado a ese nodo, para volver de la vista en grande con su panel abierto. */
function stepOfNode(
  board: BoardSnapshot,
  steps: BoardStepsApi,
  processId: ProcessId,
  nodeId: NodeId | null,
): string | null {
  if (nodeId === null) return null;
  for (const element of board.elements) {
    if (element.kind === 'frame' || element.frameId !== processId) continue;
    if (steps.getStatus(element.id)?.nodeIds.includes(nodeId) === true) return element.id;
  }
  return null;
}

/** El elemento del tablero con ese id, dentro de `container` (el panel tiene su propio lienzo). */
function boardElement(container: HTMLElement | null, elementId: string): HTMLElement | null {
  const elements = container?.querySelectorAll<HTMLElement>('.react-flow__node') ?? [];
  for (const element of elements) if (element.dataset.id === elementId) return element;
  return null;
}

function processName(board: BoardSnapshot, processId: ProcessId): string {
  const frame = board.elementsById.get(processId);
  return frame ? elementLabel(frame) : t('ui.flow.unnamedProcess');
}

type WorkspaceProps = {
  profile: BusinessProfile;
  registry: FlowDocumentRegistry;
  onStarterTemplateEvent: StarterTemplateListener | undefined;
};

function Workspace({ profile, registry, onStarterTemplateEvent }: WorkspaceProps) {
  const { store, status } = useLocalBoardStore(LOCAL_WORKSPACE_ID);
  const board = useBoardSnapshot(store);
  const catalogState = useNodeCatalog();
  const catalog = catalogState.status === 'ready' ? catalogState.catalog : null;
  const showToast = useToast();
  const { route, navigate } = useRoute();
  const wideScreen = useMediaQuery('(min-width: 1024px)');
  const flowAvailable = useMediaQuery('(min-width: 768px)');

  // ---------- Deshacer, estados de los pasos y conversión ----------

  const [undo] = useState(() => new UndoCoordinator());
  useEffect(() => undo.register(store.undoTarget()), [undo, store]);
  const undoState = useSyncExternalStore(undo.subscribe, undo.getSnapshot, undo.getSnapshot);
  const history = useMemo<BoardHistory>(
    () => ({
      ...undoState,
      undo: () => void undo.undo(),
      redo: () => void undo.redo(),
      undoIfLatest: (targetId, isLatest) => undo.undoIfLatest(targetId, isLatest),
    }),
    [undoState, undo],
  );

  const conversionHistory = useMemo<ConversionHistory>(
    () => ({ surface: 'board', coordinator: undo }),
    [undo],
  );

  const [steps] = useState(
    () => new StepStatusStore({ registry, boardStore: store, undo, getCatalog: () => catalog }),
  );
  useEffect(() => steps.connect(), [steps]);
  useEffect(() => steps.setCatalog(catalog), [steps, catalog]);
  // Las cantidades de nodos del selector de proceso salen de los flujos que retiene el StepStatusStore.
  useSyncExternalStore(steps.subscribe, steps.getRevision, steps.getRevision);
  const conversion = useBoardConversion();

  // ---------- Navegación ----------

  const goToFlow = useCallback(
    (processId: ProcessId | null, nodeId: NodeId | null = null) =>
      navigate({ view: 'flow', processId, nodeId }),
    [navigate],
  );
  const goToBoard = useCallback(
    (processId: ProcessId | null, elementId: string | null = null) =>
      navigate({ view: 'board', processId, elementId }),
    [navigate],
  );

  /**
   * «Abrir en grande»: la URL del tablero se reemplaza por una con el elemento, así «atrás» vuelve al tablero con ese
   * elemento seleccionado y su panel abierto.
   */
  const openInLarge = useCallback(
    (processId: ProcessId, elementId: string, nodeId: NodeId | null) => {
      navigate({ view: 'board', processId, elementId }, { replace: true });
      navigate({ view: 'flow', processId, nodeId });
    },
    [navigate],
  );

  useEffect(() => {
    steps.setActions({
      convert: conversion.start,
      showInTechnicalView: (elementId) => {
        const info = steps.api.getStatus(elementId);
        if (info) openInLarge(info.processId, elementId, info.nodeIds[0] ?? null);
      },
      openProcessFlow: (frameId) => {
        const processId = processOfElement(store.getSnapshot(), frameId);
        if (processId !== null) openInLarge(processId, frameId, null);
      },
    });
  }, [steps, conversion.start, openInLarge, store]);

  const [boardSelection, setBoardSelection] = useState<readonly string[]>([]);
  const onBoardSelection = useCallback(
    (ids: readonly string[]) => setBoardSelection((current) => (sameIds(current, ids) ? current : ids)),
    [],
  );

  // «/flow» sin proceso: se elige uno y se reemplaza la URL.
  const boardReady = status !== 'loading';
  useEffect(() => {
    if (route.view !== 'flow' || route.processId !== null || !boardReady) return;
    const target = chooseProcess({
      board,
      selectedElementIds: [],
      routeProcessId: null,
      lastProcessId: readString(LAST_PROCESS_KEY),
    });
    if (target !== null) navigate({ view: 'flow', processId: target, nodeId: null }, { replace: true });
  }, [route, boardReady, board, navigate]);

  const flowProcess =
    route.view === 'flow' &&
    route.processId !== null &&
    board.elementsById.get(route.processId)?.kind === 'frame'
      ? route.processId
      : null;
  useEffect(() => {
    if (flowProcess !== null) writeString(LAST_PROCESS_KEY, flowProcess);
  }, [flowProcess]);

  /** «Volver al tablero» desde la vista en grande: con el paso del nodo elegido (o el proceso) y su panel. */
  const backToBoard = () => {
    if (flowProcess === null) {
      goToBoard(route.processId);
      return;
    }
    const nodeId = route.view === 'flow' ? route.nodeId : null;
    goToBoard(flowProcess, stepOfNode(board, steps.api, flowProcess, nodeId) ?? flowProcess);
  };

  // ---------- Cámara y encuadre ----------

  // La cámara de cada vista se recuerda en memoria: al volver, se ve lo mismo que se dejó. No dispara renders.
  const [viewports] = useState(() => new Map<string, Viewport>());
  const rememberViewport = useCallback(
    (key: string, viewport: Viewport) => viewports.set(key, viewport),
    [viewports],
  );

  // El encuadre del tablero sigue a la ruta; el asistente también lo pide. Se ajusta en el render al cambiar la ruta.
  const [boardFocus, setBoardFocus] = useState(() => ({ route, request: boardFocusFor(route, 1) }));
  if (boardFocus.route !== route) {
    const nonce = (boardFocus.request?.nonce ?? 0) + 1;
    setBoardFocus({ route, request: boardFocusFor(route, nonce) ?? boardFocus.request });
  }
  const showElement = useCallback(
    (elementId: string, select = false) =>
      setBoardFocus((current) => ({
        route: current.route,
        request: { elementId, nonce: (current.request?.nonce ?? 0) + 1, ...(select && { select }) },
      })),
    [],
  );

  // ---------- Panel del paso (ADR-0017) ----------

  // Se abre con la selección (un paso dentro de un proceso, o un marco). Cerrarlo lo descarta para esa selección: la
  // misma lista (onBoardSelection conserva la referencia) lo deja cerrado; seleccionar otra cosa lo vuelve a abrir.
  const mainRef = useRef<HTMLElement>(null);
  const panelTarget = useMemo(() => stepPanelTargetFor(board, boardSelection), [board, boardSelection]);
  const [dismissedSelection, setDismissedSelection] = useState<readonly string[] | null>(null);
  const stepPanelVisible =
    route.view === 'board' &&
    status !== 'loading' &&
    panelTarget !== null &&
    dismissedSelection !== boardSelection;
  const stepPanelPresence = usePresence(stepPanelVisible, PANEL_EXIT_MS);
  // Lo último que se mostró: queda mientras el panel sale con su animación.
  const [shownTarget, setShownTarget] = useState<StepPanelTarget | null>(null);
  // Si el asistente vuelve porque se cerró el panel del paso, no le saca el foco al tablero.
  const [focusAssistantOnOpen, setFocusAssistantOnOpen] = useState(true);
  if (stepPanelVisible && !sameStepPanelTarget(shownTarget, panelTarget)) {
    setShownTarget(panelTarget);
    setFocusAssistantOnOpen(false);
  }

  const closeStepPanel = () => {
    setDismissedSelection(boardSelection);
    if (shownTarget !== null) boardElement(mainRef.current, shownTarget.id)?.focus({ preventScroll: true });
  };

  // ---------- Asistente ----------

  // A la derecha hay un panel por vez: el del paso tapa al asistente sin cerrarlo, y abrir el asistente cierra el del
  // paso. Al cerrar el del paso, el asistente vuelve si estaba abierto.
  const [assistantOpen, setAssistantOpen] = useState(() => readString(ASSISTANT_OPEN_KEY) !== 'false');
  const showAssistant = route.view === 'board';
  const assistantVisible = assistantOpen && showAssistant && !stepPanelVisible;
  const assistantPresence = usePresence(assistantVisible, PANEL_EXIT_MS);
  const openAssistant = useCallback(() => {
    setDismissedSelection(boardSelection);
    setFocusAssistantOnOpen(true);
    setAssistantOpen(true);
  }, [boardSelection]);
  const toggleAssistant = () => {
    if (assistantVisible) setAssistantOpen(false);
    else openAssistant();
  };
  const localModel = useLocalModel();
  const selectedModel = localModel.status.state === 'available' ? localModel.status.selected : null;
  const assistant = useMemo(
    () =>
      new AssistantWithFallback(
        selectedModel ? new OllamaAssistant({ baseUrl: LOCAL_AI_BASE_URL, model: selectedModel }) : null,
        new BasicAssistant(),
      ),
    [selectedModel],
  );
  const conversation = useAssistantConversation(profile, assistant);

  useEffect(() => {
    writeString(ASSISTANT_OPEN_KEY, String(assistantOpen));
  }, [assistantOpen]);

  useEffect(() => {
    if (status === 'unavailable') showToast(t('board.storageUnavailable'), { tone: 'warning' });
  }, [status, showToast]);

  /** Dibuja un borrador como proceso, lo encuadra y avisa con la opción de deshacer. */
  const drawDraft = useCallback(
    (draft: ProcessDraft, message: string): ProcessLayout => {
      const layout = layoutProcessDraft(draft, findFreeOrigin(store.getSnapshot().elements), newId);
      store.addElements([layout.frame, ...layout.steps], layout.connectors);
      showElement(layout.frame.id);
      showToast(message, {
        tone: 'success',
        action: boardUndoToastAction({ store, history, label: t('board.toast.undo'), showToast }),
      });
      return layout;
    },
    [store, showElement, showToast, history],
  );
  const acceptDraft = useCallback(
    (draft: ProcessDraft): string =>
      drawDraft(draft, t('board.toast.processAdded', { name: draft.name })).frame.id,
    [drawDraft],
  );

  // ---------- Plantilla de arranque (primer ingreso) ----------

  const starter = useStarterTemplateOffer({
    profile,
    board: store,
    boardReady,
    boardEmpty: board.elements.length === 0,
    visible: route.view === 'board',
    onEvent: onStarterTemplateEvent,
  });
  const chooseStart = (choice: StarterChoice) => {
    starter.choose(choice);
    if (choice === 'assistant') openAssistant();
    if (choice === 'example' && starter.template !== null) {
      const { draft } = starter.template;
      const layout = drawDraft(draft, t('starterTemplate.toast.added', { name: draft.name }));
      starter.trackExample(layout.frame.id, [layout.frame.id, ...layout.steps.map((step) => step.id)]);
    }
  };

  // ---------- Barra superior ----------

  const [topBarSlot, setTopBarSlot] = useState<HTMLElement | null>(null);
  const processes = listProcesses(board).map((process) => ({
    ...process,
    nodeCount: steps.getNodeCount(process.id),
  }));
  // En el tablero no hay cambio de vista (ADR-0017); en grande, la vuelta al tablero y el selector de proceso.
  const navigation =
    route.view === 'flow' ? (
      <>
        <Button
          size="sm"
          variant="secondary"
          icon={<ArrowLeft aria-hidden="true" size={16} />}
          onClick={backToBoard}
        >
          {t('workspace.backToBoard')}
        </Button>
        {processes.length > 0 && (
          <ProcessSelector processes={processes} value={flowProcess} onChange={(id) => goToFlow(id)} />
        )}
      </>
    ) : undefined;

  const conversionProcess =
    conversion.elementId === null ? null : processOfElement(board, conversion.elementId);

  return (
    <div className="flex h-dvh flex-col bg-background">
      <TopBar
        businessName={profile.businessName}
        subtitle={industryOf(profile)}
        assistantOpen={assistantVisible}
        onToggleAssistant={toggleAssistant}
        navigation={navigation}
        showAssistantToggle={showAssistant}
        actionsSlotRef={route.view === 'flow' ? setTopBarSlot : undefined}
      />
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <main ref={mainRef} className="relative min-w-0 flex-1">
          {status === 'loading' ? (
            <div role="status" className="grid h-full place-items-center text-muted-foreground">
              <span className="flex items-center gap-2">
                <Loader2 aria-hidden="true" size={18} className="animate-spin" />
                {t('board.loading')}
              </span>
            </div>
          ) : route.view === 'board' ? (
            <ReactFlowProvider>
              <BoardCanvas
                store={store}
                focusRequest={boardFocus.request}
                onOpenAssistant={openAssistant}
                history={history}
                steps={steps.api}
                initialViewport={viewports.get(BOARD_VIEWPORT_KEY) ?? null}
                onViewportChange={(viewport) => rememberViewport(BOARD_VIEWPORT_KEY, viewport)}
                onSelectionChange={onBoardSelection}
              />
            </ReactFlowProvider>
          ) : !flowAvailable ? (
            <div className="grid h-full place-items-center">
              <EmptyState
                icon={MonitorSmartphone}
                title={t('workspace.tooSmall.title')}
                body={t('workspace.tooSmall.body')}
                actions={
                  <Button onClick={backToBoard}>
                    {t('workspace.tooSmall.goToBoard')}
                  </Button>
                }
              />
            </div>
          ) : processes.length === 0 ? (
            <NoProcessesState onGoToBoard={() => goToBoard(null)} />
          ) : flowProcess === null ? (
            route.processId === null ? null : (
              <div className="grid h-full place-items-center">
                <EmptyState
                  icon={SearchX}
                  title={t('workspace.missing.title')}
                  body={t('workspace.missing.body')}
                  actions={<Button onClick={() => goToBoard(null)}>{t('workspace.goToBoard')}</Button>}
                />
              </div>
            )
          ) : (
            <Suspense fallback={<FlowLoading />}>
              <TechnicalView
                key={flowProcess}
                processId={flowProcess}
                boardStore={store}
                focusNodeId={route.view === 'flow' ? route.nodeId : null}
                readOnly={!wideScreen}
                topBarSlot={topBarSlot}
                initialViewport={viewports.get(`flow:${flowProcess}`) ?? null}
                onViewportChange={(viewport) => rememberViewport(`flow:${flowProcess}`, viewport)}
                onSelectNode={(nodeId) =>
                  navigate({ view: 'flow', processId: flowProcess, nodeId }, { replace: true })
                }
                onShowInBoard={(elementId) => goToBoard(flowProcess, elementId)}
                onGoToBoard={backToBoard}
              />
            </Suspense>
          )}
        </main>
        {stepPanelPresence.mounted && shownTarget !== null && (
          <StepPanel
            key={`${shownTarget.kind}:${shownTarget.id}`}
            presence={stepPanelPresence.state}
            target={shownTarget}
            board={board}
            steps={steps.api}
            openLargeAvailable={flowAvailable}
            onClose={closeStepPanel}
            onOpenLarge={(nodeId) => openInLarge(shownTarget.processId, shownTarget.id, nodeId)}
            onConvert={conversion.start}
            renderLogic={(scope) => (
              <Suspense fallback={<FlowLoading />}>
                <StepLogic
                  processId={shownTarget.processId}
                  processName={processName(board, shownTarget.processId)}
                  boardStore={store}
                  scope={scope}
                  readOnly={!wideScreen}
                  onOpenLarge={(nodeId) => openInLarge(shownTarget.processId, shownTarget.id, nodeId)}
                  onShowInBoard={(elementId) => showElement(elementId, true)}
                />
              </Suspense>
            )}
          />
        )}
        {assistantPresence.mounted && (
          <AssistantPanel
            presence={assistantPresence.state}
            conversation={conversation}
            modelStatus={localModel.status}
            onSelectModel={localModel.selectModel}
            onRecheckModel={localModel.recheck}
            onClose={() => setAssistantOpen(false)}
            onAcceptDraft={acceptDraft}
            onShowElement={showElement}
            autoFocus={focusAssistantOnOpen}
          />
        )}
      </div>
      {starter.template !== null && (
        <StarterChoiceDialog open={starter.open} template={starter.template} onChoose={chooseStart} />
      )}
      {route.view === 'board' && conversion.elementId !== null && conversionProcess !== null && (
        <ConvertElementDialog
          elementId={conversion.elementId}
          processId={conversionProcess}
          board={board}
          catalog={catalog}
          history={conversionHistory}
          onClose={conversion.close}
          onShowInTechnicalView={(processId, nodeId) => goToFlow(processId, nodeId)}
        />
      )}
    </div>
  );
}

function FlowLoading() {
  return (
    <div role="status" className="grid h-full place-items-center text-muted-foreground">
      <span className="flex items-center gap-2">
        <Loader2 aria-hidden="true" size={18} className="animate-spin" />
        {t('workspace.loading')}
      </span>
    </div>
  );
}
