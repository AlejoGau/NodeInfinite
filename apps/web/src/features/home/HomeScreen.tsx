import type { BusinessProfile, NodeId, ProcessDraft, ProcessId } from '@nodeinfinite/contracts';
import { ReactFlowProvider, type Viewport } from '@xyflow/react';
import { Loader2, MonitorSmartphone, SearchX } from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';

import { formatRoute, type Route, type WorkspaceView } from '../../app/navigation';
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
import {
  ConvertElementDialog,
  StepStatusStore,
  useBoardConversion,
  type BoardHistory,
  type ConversionHistory,
} from '../board/conversion';
import { findFreeOrigin } from '../board/model/geometry';
import { layoutProcessDraft, type ProcessLayout } from '../board/model/process-layout';
import { useBoardSnapshot, useLocalBoardStore } from '../board/use-board';
import {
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
import { TopBar } from './TopBar';
import { ViewSwitch } from './ViewSwitch';

/** Por ahora hay un solo espacio de trabajo, local. Con cuentas, cada organización tendrá los suyos. */
const LOCAL_WORKSPACE_ID = 'local';
const ASSISTANT_OPEN_KEY = 'nodeinfinite.assistant.open';
const LAST_PROCESS_KEY = 'nodeinfinite.flow.lastProcessId';
const PANEL_EXIT_MS = 200;
const BOARD_VIEWPORT_KEY = 'board';

// La vista técnica (lienzo de nodos, inspector y expresiones) se descarga recién cuando se abre.
const TechnicalView = lazy(() =>
  import('../flow-editor/TechnicalView').then((module) => ({ default: module.TechnicalView })),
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
 * La pantalla de trabajo (docs/12-vista-tecnica.md §9.10): la vista negocio (el tablero y el asistente) y la vista
 * técnica (el flujo de un proceso), con el registro de flujos y el catálogo compartidos por las dos.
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
    () => ({ ...undoState, undo: () => void undo.undo(), redo: () => void undo.redo() }),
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

  useEffect(() => {
    steps.setActions({
      convert: conversion.start,
      showInTechnicalView: (elementId) => {
        const info = steps.api.getStatus(elementId);
        if (info) goToFlow(info.processId, info.nodeIds[0] ?? null);
      },
      openProcessFlow: (frameId) => goToFlow(processOfElement(store.getSnapshot(), frameId)),
    });
  }, [steps, conversion.start, goToFlow, store]);

  const [boardSelection, setBoardSelection] = useState<readonly string[]>([]);
  const onBoardSelection = useCallback(
    (ids: readonly string[]) => setBoardSelection((current) => (sameIds(current, ids) ? current : ids)),
    [],
  );

  /** A qué proceso lleva «Técnica» (§10.1). */
  const flowTarget = (): ProcessId | null =>
    chooseProcess({
      board,
      selectedElementIds: route.view === 'board' ? boardSelection : [],
      routeProcessId: route.processId,
      lastProcessId: readString(LAST_PROCESS_KEY),
    });

  const onNavigate = (view: WorkspaceView) => {
    if (view === 'flow') goToFlow(flowTarget());
    else goToBoard(route.processId);
  };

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
    (elementId: string) =>
      setBoardFocus((current) => ({
        route: current.route,
        request: { elementId, nonce: (current.request?.nonce ?? 0) + 1 },
      })),
    [],
  );

  // ---------- Asistente ----------

  const [assistantOpen, setAssistantOpen] = useState(() => readString(ASSISTANT_OPEN_KEY) !== 'false');
  const showAssistant = route.view === 'board';
  const assistantPresence = usePresence(assistantOpen && showAssistant, PANEL_EXIT_MS);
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
        action: { label: t('board.toast.undo'), onAction: () => store.undo() },
      });
      return layout;
    },
    [store, showElement, showToast],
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
    if (choice === 'assistant') setAssistantOpen(true);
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
  const navigation = (
    <>
      <ViewSwitch
        view={route.view}
        boardHref={formatRoute({ view: 'board', processId: route.processId, elementId: null })}
        flowHref={formatRoute({ view: 'flow', processId: flowTarget(), nodeId: null })}
        flowAvailable={flowAvailable}
        onNavigate={onNavigate}
      />
      {route.view === 'flow' && processes.length > 0 && (
        <ProcessSelector processes={processes} value={flowProcess} onChange={(id) => goToFlow(id)} />
      )}
    </>
  );

  const conversionProcess =
    conversion.elementId === null ? null : processOfElement(board, conversion.elementId);

  return (
    <div className="flex h-dvh flex-col bg-background">
      <TopBar
        businessName={profile.businessName}
        subtitle={industryOf(profile)}
        assistantOpen={assistantOpen}
        onToggleAssistant={() => setAssistantOpen((open) => !open)}
        navigation={navigation}
        showAssistantToggle={showAssistant}
        actionsSlotRef={route.view === 'flow' ? setTopBarSlot : undefined}
      />
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <main className="relative min-w-0 flex-1">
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
                onOpenAssistant={() => setAssistantOpen(true)}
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
                  <Button onClick={() => goToBoard(route.processId)}>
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
                onGoToBoard={() => goToBoard(flowProcess)}
              />
            </Suspense>
          )}
        </main>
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
