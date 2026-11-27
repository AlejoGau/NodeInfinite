import type { CatalogIndex, DiagnosticFix, NodeId, ParameterPath, ProcessId } from '@nodeinfinite/contracts';
import { ReactFlowProvider } from '@xyflow/react';
import { CircleX, Loader2, MousePointerClick, Workflow } from 'lucide-react';
import { useId, useMemo, useRef, useState } from 'react';

import { Button } from '../../../components/ui/Button';
import { EmptyState } from '../../../components/ui/EmptyState';
import { useToast } from '../../../components/ui/toast';
import { undoToastAction } from '../../../components/ui/undo-toast-action';
import { t } from '../../../i18n/t';
import type { BoardStore } from '../../board/model/board-store';
import { useBoardSnapshot } from '../../board/use-board';
import {
  applyDiagnosticFix,
  bindingLabels as computeBindingLabels,
  useFlowDocument,
  useFlowSnapshot,
  type FlowStore,
} from '../../flow-document';
import { useNodeCatalog } from '../../node-catalog';
import { FlowCanvas } from '../canvas/FlowCanvas';
import { NodeInspector, type InspectorFocus } from '../inspector/NodeInspector';
import { useInspectorBoard } from '../inspector/use-inspector-board';
import { deleteWithUndo } from '../model/canvas-commands';
import { stepValidation } from '../model/step-validation';
import { useLiveValidation } from '../model/use-live-validation';
import { ConnectionsDialog } from '../palette/ConnectionsDialog';
import { ProblemsList } from '../panel/ProblemsList';

/** Qué lógica muestra el panel: la de un paso (sus nodos) o la del proceso entero. */
export type StepLogicScope =
  | { readonly kind: 'step'; readonly elementId: string; readonly nodeIds: readonly NodeId[] }
  | { readonly kind: 'process' };

export type StepLogicProps = {
  processId: ProcessId;
  processName: string;
  boardStore: BoardStore;
  scope: StepLogicScope;
  /** Entre 768 y 1023 px el inspector queda solo para leer, como en la vista técnica. */
  readOnly: boolean;
  /** «Abrir en grande» enfocado en ese nodo (o en el flujo, con null): para lo que el panel no hace. */
  onOpenLarge: (nodeId: NodeId | null) => void;
  onShowInBoard: (elementId: string) => void;
};

const NO_VIEWPORT_CHANGE = () => {};
const NO_PALETTE = () => {};

/**
 * La lógica de un paso dentro del panel del paso (ADR-0017): el flujo chico (el lienzo técnico en modo compacto, con la
 * cámara en los nodos del paso), el inspector del nodo elegido y los problemas. El lienzo chico no cambia la forma del
 * flujo (agregar, mover o conectar nodos se hace en grande); el inspector sí edita, con su propio «Deshacer».
 */
export function StepLogic(props: StepLogicProps) {
  return (
    <ReactFlowProvider>
      <StepLogicLoader {...props} />
    </ReactFlowProvider>
  );
}

function StepLogicLoader(props: StepLogicProps) {
  const catalogState = useNodeCatalog();
  const { store, status } = useFlowDocument(props.processId);
  if (catalogState.status === 'error') {
    return (
      <EmptyState
        icon={CircleX}
        tone="error"
        title={t('workspace.catalogError.title')}
        body={t('workspace.catalogError.body')}
        actions={<Button onClick={catalogState.retry}>{t('workspace.retry')}</Button>}
      />
    );
  }
  if (catalogState.status === 'loading' || status === 'loading') {
    return (
      <p role="status" className="flex items-center justify-center gap-2 py-10 text-muted-foreground">
        <Loader2 aria-hidden="true" size={18} className="animate-spin" />
        {t('workspace.loading')}
      </p>
    );
  }
  return <StepLogicContent {...props} store={store} catalog={catalogState.catalog} />;
}

function StepLogicContent({
  processId,
  processName,
  boardStore,
  scope,
  readOnly: narrowScreen,
  onOpenLarge,
  onShowInBoard,
  store,
  catalog,
}: StepLogicProps & { store: FlowStore; catalog: CatalogIndex }) {
  const showToast = useToast();
  const snapshot = useFlowSnapshot(store);
  const board = useBoardSnapshot(boardStore);
  const readOnly = narrowScreen || snapshot.readOnly;
  const canvasRef = useRef<HTMLDivElement>(null);
  const flowHeadingId = useId();
  const problemsHeadingId = useId();
  const { service, validation } = useLiveValidation({ store, catalog, boardStore, processId });

  const stepNodeIds = useMemo(
    () => (scope.kind === 'step' ? scope.nodeIds.filter((id) => snapshot.nodesById.has(id)) : null),
    [scope, snapshot],
  );
  const [selectedNodeId, setSelectedNodeId] = useState<NodeId | null>(() => stepNodeIds?.[0] ?? null);
  const selected = selectedNodeId !== null && snapshot.nodesById.has(selectedNodeId) ? selectedNodeId : null;
  const selectedNodeIds = useMemo(() => (selected === null ? [] : [selected]), [selected]);
  const [inspectorFocus, setInspectorFocus] = useState<InspectorFocus | null>(null);
  const [connectionsNodeId, setConnectionsNodeId] = useState<NodeId | null>(null);

  const labels = useMemo(() => computeBindingLabels(board, snapshot), [board, snapshot]);
  const { inspectorBoard } = useInspectorBoard({ board, snapshot, processId, catalog, inspectorNodeId: selected });
  const problems = useMemo(
    () =>
      scope.kind === 'step' && stepNodeIds !== null
        ? stepValidation(validation, { elementId: scope.elementId, nodeIds: stepNodeIds })
        : validation,
    [scope, stepNodeIds, validation],
  );

  const nodeElement = (nodeId: NodeId) =>
    [...(canvasRef.current?.querySelectorAll<HTMLElement>('.react-flow__node') ?? [])].find(
      (element) => element.dataset.id === nodeId,
    ) ?? null;

  const selectNode = (nodeId: NodeId | null) => setSelectedNodeId(nodeId);

  const closeInspector = () => {
    const closing = selected;
    setSelectedNodeId(null);
    if (closing !== null) nodeElement(closing)?.focus({ preventScroll: true });
  };

  const goToProblem = (nodeId: NodeId, parameterPath?: ParameterPath) => {
    if (!snapshot.nodesById.has(nodeId)) return;
    selectNode(nodeId);
    if (parameterPath !== undefined) setInspectorFocus({ parameterPath, nonce: Date.now() });
  };

  const applyFix = (fix: DiagnosticFix) => {
    // La clave se cambia en el inspector; agregar un disparador, en grande (con la paleta).
    if (fix.kind === 'editKey') {
      selectNode(fix.nodeId);
      return;
    }
    if (fix.kind === 'addTrigger' || readOnly) {
      onOpenLarge(null);
      return;
    }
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

  const deleteNode = (nodeId: NodeId) => {
    if (readOnly) return;
    const removed = deleteWithUndo(store, { nodeIds: [nodeId], edgeIds: [] }, showToast, { bindingLabels: labels });
    if (removed.removedNodes > 0) setSelectedNodeId(null);
  };

  const isEmpty = snapshot.definition.nodes.length === 0;
  const flowHeading =
    scope.kind === 'step' ? t('workspace.stepPanel.stepFlowHeading') : t('workspace.stepPanel.processFlowHeading');

  return (
    <div className="flex flex-col">
      <section aria-labelledby={flowHeadingId} className="px-4 pt-4 pb-3">
        <h3 id={flowHeadingId} className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground">
          <Workflow aria-hidden="true" size={16} className="text-muted-foreground" />
          {flowHeading}
        </h3>
        {isEmpty ? (
          <EmptyState
            icon={Workflow}
            title={t('workspace.stepPanel.emptyFlow.title')}
            body={t('workspace.stepPanel.emptyFlow.body')}
          />
        ) : (
          <div
            ref={canvasRef}
            className="relative h-64 overflow-hidden rounded-xl border border-border bg-flow-canvas"
          >
            <FlowCanvas
              compact
              store={store}
              catalog={catalog}
              validation={service}
              bindingLabels={labels}
              selectedNodeIds={selectedNodeIds}
              focusRequest={null}
              // El flujo chico no cambia la forma del flujo: eso se hace en grande.
              readOnly
              hasConvertibleSteps={false}
              initialViewport={null}
              fitNodeIds={stepNodeIds ?? undefined}
              onViewportChange={NO_VIEWPORT_CHANGE}
              onSelectionChange={(ids) => selectNode(ids.length === 1 ? (ids[0] ?? null) : null)}
              onOpenInspector={selectNode}
              onOpenConnections={(nodeId) => setConnectionsNodeId(nodeId)}
              onShowInBoard={onShowInBoard}
              onRequestPalette={NO_PALETTE}
              onConvertFromBoard={NO_PALETTE}
              processName={processName}
            />
          </div>
        )}
      </section>

      {selected === null ? (
        !isEmpty && (
          <p className="mx-4 mb-3 flex items-center gap-2 rounded-lg bg-surface-muted px-3 py-2 text-sm text-muted-foreground">
            <MousePointerClick aria-hidden="true" size={16} className="shrink-0" />
            {t('workspace.stepPanel.inspectorHint')}
          </p>
        )
      ) : (
        <NodeInspector
          embedded
          presence="entering"
          store={store}
          catalog={catalog}
          validation={validation}
          nodeId={selected}
          board={inspectorBoard}
          focus={inspectorFocus}
          readOnly={readOnly}
          onClose={closeInspector}
          onShowInBoard={onShowInBoard}
          onDeleteNode={deleteNode}
          onOpenConnections={(nodeId) => setConnectionsNodeId(nodeId)}
        />
      )}

      {!isEmpty && (
        <section aria-labelledby={problemsHeadingId} className="border-t border-border px-4 py-3">
          <h3 id={problemsHeadingId} className="mb-2 text-sm font-semibold text-foreground">
            {t('workspace.stepPanel.problemsHeading')}
          </h3>
          <ProblemsList
            snapshot={snapshot}
            catalog={catalog}
            validation={problems}
            onGoToNode={goToProblem}
            onGoToEdge={(edgeId) => onOpenLarge(snapshot.edgesById.get(edgeId)?.source.nodeId ?? null)}
            onApplyFix={applyFix}
            onShowInBoard={onShowInBoard}
          />
        </section>
      )}

      {connectionsNodeId !== null && (
        <ConnectionsDialog
          store={store}
          catalog={catalog}
          nodeId={connectionsNodeId}
          onClose={() => setConnectionsNodeId(null)}
        />
      )}
    </div>
  );
}
