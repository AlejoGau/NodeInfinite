import {
  isContentElement,
  type CatalogIndex,
  type CatalogNodeType,
  type ContentElement,
  type NodeId,
  type ProcessId,
} from '@nodeinfinite/contracts';
import { suggestEdgesFromConnectors, type SuggestedEdge } from '@nodeinfinite/flow-rules';
import { Loader2 } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';

import { Button } from '../../../components/ui/Button';
import { Checkbox } from '../../../components/ui/Checkbox';
import { Dialog } from '../../../components/ui/Dialog';
import { RadioGroup } from '../../../components/ui/RadioGroup';
import { Tabs } from '../../../components/ui/Tabs';
import { useToast } from '../../../components/ui/toast';
import { undoToastAction } from '../../../components/ui/undo-toast-action';
import { t } from '../../../i18n/t';
import type { UndoCoordinator } from '../../../shared/undo-coordinator';
import {
  elementLabel,
  useFlowDocument,
  useFlowSnapshot,
  type FlowSnapshot,
  type FlowStore,
  type HistoryStep,
} from '../../flow-document';
import { connectPorts } from '../../flow-editor/model/canvas-commands';
import { NodeTypeList } from '../../flow-editor/palette/NodeTypeList';
import {
  keywordConversionSuggester,
  type CatalogMatch,
  type ConversionSuggestionInput,
} from '../../node-catalog';
import type { BoardSnapshot } from '../model/board-store';
import { convertElementToNode, firstLineOf } from './convert-element';

/**
 * En qué historia queda la conversión: 'board' desde la vista negocio, donde el «Deshacer» de los avisos pasa por el
 * UndoCoordinator (como Ctrl+Z); 'flowEditor' desde Pendientes de la vista técnica.
 */
export type ConversionHistory =
  { readonly surface: 'board'; readonly coordinator: UndoCoordinator } | { readonly surface: 'flowEditor' };

export type ConvertElementDialogProps = {
  elementId: string;
  processId: ProcessId;
  board: BoardSnapshot;
  catalog: CatalogIndex | null;
  history: ConversionHistory;
  onClose: () => void;
  onShowInTechnicalView: (processId: ProcessId, nodeId: NodeId) => void;
};

type DialogTab = 'new' | 'existing';
type Stage =
  | { readonly kind: 'choose' }
  /** `step`: el paso de la conversión; las uniones elegidas se suman a él. */
  | { readonly kind: 'edges'; readonly edges: readonly SuggestedEdge[]; readonly step: HistoryStep | null };

const listFormat = new Intl.ListFormat('es', { type: 'conjunction' });

/** «Porque el paso habla de «mandar» y «recordatorio»». Sin palabras, sin razón. */
export function suggestionReason(match: CatalogMatch): string {
  if (match.matchedKeywords.length === 0) return '';
  return t('conversion.dialog.reason', {
    keywords: listFormat.format(match.matchedKeywords.map((keyword) => `«${keyword}»`)),
  });
}

function suggestionKind(element: ContentElement): ConversionSuggestionInput['element']['kind'] {
  return element.kind === 'shape' ? element.variant : element.kind;
}

function suggestionInput(
  element: ContentElement,
  board: BoardSnapshot,
  frameName: string,
  catalog: CatalogIndex,
): ConversionSuggestionInput {
  const neighbors: ConversionSuggestionInput['neighbors'][number][] = [];
  for (const connector of board.connectors) {
    const otherId =
      connector.from === element.id ? connector.to : connector.to === element.id ? connector.from : null;
    const other = otherId === null ? undefined : board.elementsById.get(otherId);
    if (other === undefined || !isContentElement(other)) continue;
    neighbors.push({ text: other.text, direction: connector.to === element.id ? 'incoming' : 'outgoing' });
  }
  return {
    element: { text: element.text, kind: suggestionKind(element) },
    neighbors,
    frameName,
    catalog,
  };
}

/** Diálogo «Convertir en paso automatizado» (docs/12-vista-tecnica.md §10.13). Lenguaje de negocio: nunca dice «nodo». */
export function ConvertElementDialog(props: ConvertElementDialogProps) {
  const { elementId, processId, board, onClose } = props;
  const { store, status } = useFlowDocument(processId);
  const element = board.elementsById.get(elementId);
  const frame = board.elementsById.get(processId);
  const open = element !== undefined && isContentElement(element) && frame !== undefined;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('conversion.dialog.title')}
      {...(open && {
        description: t('conversion.dialog.context', {
          label: elementLabel(element) || t('board.element.emptyText'),
          process: elementLabel(frame),
        }),
      })}
      size="md"
    >
      {open &&
        (status === 'loading' || props.catalog === null ? (
          <ConversionSkeleton />
        ) : (
          <ConversionContent
            {...props}
            element={element}
            frameName={elementLabel(frame)}
            store={store}
            catalog={props.catalog}
          />
        ))}
    </Dialog>
  );
}

function ConversionSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-3">
      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 aria-hidden="true" size={16} className="animate-spin" />
        {t('conversion.dialog.loading')}
      </p>
      {[0, 1, 2].map((row) => (
        <span key={row} aria-hidden="true" className="h-12 animate-pulse rounded-lg bg-surface-muted" />
      ))}
    </div>
  );
}

type ContentProps = ConvertElementDialogProps & {
  element: ContentElement;
  frameName: string;
  store: FlowStore;
  catalog: CatalogIndex;
};

function ConversionContent({
  element,
  frameName,
  board,
  store,
  catalog,
  processId,
  history,
  onClose,
  onShowInTechnicalView,
}: ContentProps) {
  const { surface } = history;
  const showToast = useToast();
  const snapshot = useFlowSnapshot(store);
  const [tab, setTab] = useState<DialogTab>('new');
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<readonly CatalogMatch[]>([]);
  const [stage, setStage] = useState<Stage>({ kind: 'choose' });
  const label = firstLineOf(element.text);

  // Las sugerencias llegan por una promesa (el mismo puerto lo va a implementar la IA): el estado se escribe en su callback.
  const input = useMemo(
    () => suggestionInput(element, board, frameName, catalog),
    [element, board, frameName, catalog],
  );
  useEffect(() => {
    const controller = new AbortController();
    keywordConversionSuggester.suggest(input, controller.signal).then(
      (found) => {
        if (controller.signal.aborted) return;
        setSuggestions(
          found.flatMap((suggestion) => {
            const [node] = suggestion.nodes;
            const nodeType = node && catalog.getNodeType(node.type, node.typeVersion);
            return nodeType
              ? [{ nodeType, score: suggestion.confidence, matchedKeywords: suggestion.matchedKeywords }]
              : [];
          }),
        );
      },
      () => {},
    );
    return () => controller.abort();
  }, [input, catalog]);

  const unboundNodes = snapshot.definition.nodes.filter((node) => !snapshot.bindingByNodeId.has(node.id));

  /** El «Deshacer» del aviso: solo si el paso sigue siendo el último (de toda la vista negocio, con 'board'). */
  const undoStepAction = (step: HistoryStep | null) =>
    undoToastAction(
      t('conversion.toast.undo'),
      () =>
        history.surface === 'board'
          ? history.coordinator.undoIfLatest(store.undoTargetId('board'), () => store.isLatestStep(step))
          : store.undoStep(step),
      showToast,
    );

  const convert = (nodeType: CatalogNodeType) => {
    const result = convertElementToNode({ store, element, nodeType, surface });
    if (!result.ok) {
      showToast(t('conversion.dialog.failed'), { tone: 'warning' });
      return;
    }
    const { nodeId } = result.value;
    const step = store.latestStep(surface);
    showToast(t('conversion.toast.converted', { label: label || nodeType.display.name }), {
      tone: 'success',
      action: {
        label: t('conversion.toast.showInTechnicalView'),
        onAction: () => onShowInTechnicalView(processId, nodeId),
      },
      secondaryAction: undoStepAction(step),
    });
    const edges = suggestEdgesFromConnectors({
      elementId: element.id,
      connectors: board.connectors,
      definition: store.getSnapshot().definition,
      catalog,
    });
    if (edges.length === 0) onClose();
    else setStage({ kind: 'edges', edges, step });
  };

  const bind = (nodeId: NodeId) => {
    const result = store.bindElement(element.id, [nodeId], surface);
    if (!result.ok) {
      showToast(t('conversion.dialog.failed'), { tone: 'warning' });
      return;
    }
    const step = store.latestStep(surface);
    showToast(t('conversion.toast.bound', { label: label || elementLabel(element) }), {
      tone: 'success',
      action: {
        label: t('conversion.toast.showInTechnicalView'),
        onAction: () => onShowInTechnicalView(processId, nodeId),
      },
      secondaryAction: undoStepAction(step),
    });
    onClose();
  };

  if (stage.kind === 'edges') {
    return (
      <SuggestedEdgesStep
        edges={stage.edges}
        elementId={element.id}
        board={board}
        onConnect={(chosen) => {
          // Se suman al paso de la conversión: el «Deshacer» de su aviso (y Ctrl+Z) quita todo junto.
          const connected = store.extendStep(
            stage.step,
            () =>
              chosen.filter((edge) => connectPorts(store, catalog, edge.source, edge.target, surface).ok)
                .length,
          );
          if (connected > 0) showToast(t('conversion.toast.edgesConnected'), { tone: 'success' });
          onClose();
        }}
        onSkip={onClose}
      />
    );
  }

  if (snapshot.readOnly) {
    return <p className="text-sm text-muted-foreground">{t('conversion.dialog.readOnly')}</p>;
  }

  return (
    <Tabs
      label={t('conversion.dialog.tabsLabel')}
      tabs={[
        { id: 'new', label: t('conversion.dialog.tab.new') },
        { id: 'existing', label: t('conversion.dialog.tab.existing', { count: unboundNodes.length }) },
      ]}
      selectedId={tab}
      onSelect={(id) => setTab(id === 'existing' ? 'existing' : 'new')}
      renderPanel={(id) =>
        id === 'existing' ? (
          <ExistingSteps snapshot={snapshot} catalog={catalog} onBind={bind} />
        ) : (
          <div className="pt-3">
            <NodeTypeList
              label={t('conversion.dialog.searchLabel')}
              catalog={catalog}
              query={query}
              onQueryChange={setQuery}
              suggestions={suggestions}
              suggestionsLabel={t('conversion.dialog.suggested')}
              describeSuggestion={suggestionReason}
              onChoose={convert}
              autoFocus
              emptyMessage={t('conversion.dialog.noResults')}
            />
          </div>
        )
      }
    />
  );
}

function ExistingSteps({
  snapshot,
  catalog,
  onBind,
}: {
  snapshot: FlowSnapshot;
  catalog: CatalogIndex;
  onBind: (nodeId: NodeId) => void;
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  const nodes = snapshot.definition.nodes.filter((node) => !snapshot.bindingByNodeId.has(node.id));
  if (nodes.length === 0) {
    return <p className="pt-3 text-sm text-muted-foreground">{t('conversion.dialog.existingEmpty')}</p>;
  }
  const chosenNode = nodes.find((node) => node.id === chosen);
  return (
    <div className="flex flex-col gap-4 pt-3">
      <RadioGroup
        label={t('conversion.dialog.existingLabel')}
        value={chosen}
        onChange={setChosen}
        options={nodes.map((node) => ({
          value: node.id,
          label: t('conversion.dialog.existingOption', {
            label: node.label,
            type: catalog.getNodeType(node.type, node.typeVersion)?.display.name ?? node.type,
          }),
        }))}
      />
      <div className="flex justify-end">
        <Button
          disabled={chosenNode === undefined}
          onClick={() => {
            if (chosenNode) onBind(chosenNode.id);
          }}
        >
          {t('conversion.dialog.bind')}
        </Button>
      </div>
    </div>
  );
}

function edgeKey(edge: SuggestedEdge): string {
  return `${edge.source.nodeId}:${edge.source.port}>${edge.target.nodeId}:${edge.target.port}`;
}

/** Segundo paso: las uniones que sugieren los conectores del tablero, todas sin marcar (doc 05: se sugieren, no se crean). */
function SuggestedEdgesStep({
  edges,
  elementId,
  board,
  onConnect,
  onSkip,
}: {
  edges: readonly SuggestedEdge[];
  elementId: string;
  board: BoardSnapshot;
  onConnect: (chosen: readonly SuggestedEdge[]) => void;
  onSkip: () => void;
}) {
  const titleId = useId();
  const [checked, setChecked] = useState<ReadonlySet<string>>(() => new Set());
  const labelOf = (id: string) => {
    const element = board.elementsById.get(id);
    return element ? elementLabel(element) : id;
  };
  const others = new Set(
    edges.map((edge) => (edge.fromElementId === elementId ? edge.toElementId : edge.fromElementId)),
  );
  const [onlyOther] = others;
  const body =
    others.size === 1 && onlyOther !== undefined
      ? t('conversion.edges.bodyOne', { label: labelOf(onlyOther) })
      : t('conversion.edges.bodyMany');

  return (
    <div className="flex flex-col gap-4">
      <h3 id={titleId} className="font-semibold">
        {t('conversion.edges.title')}
      </h3>
      <p className="text-sm text-muted-foreground">{body}</p>
      <div role="group" aria-labelledby={titleId} className="flex flex-col gap-2">
        {edges.map((edge) => {
          const key = edgeKey(edge);
          return (
            <Checkbox
              key={key}
              checked={checked.has(key)}
              onChange={(value) =>
                setChecked((current) => {
                  const next = new Set(current);
                  if (value) next.add(key);
                  else next.delete(key);
                  return next;
                })
              }
              label={t('conversion.edges.option', {
                from: labelOf(edge.fromElementId),
                to: labelOf(edge.toElementId),
              })}
            />
          );
        })}
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onSkip}>
          {t('conversion.edges.skip')}
        </Button>
        <Button
          disabled={checked.size === 0}
          onClick={() => onConnect(edges.filter((edge) => checked.has(edgeKey(edge))))}
        >
          {t('conversion.edges.connect')}
        </Button>
      </div>
    </div>
  );
}
