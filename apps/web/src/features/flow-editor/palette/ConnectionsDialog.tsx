import {
  ERROR_PORT,
  MAIN_PORT,
  type CatalogIndex,
  type EdgeId,
  type FlowNode,
  type NodeId,
} from '@nodeinfinite/contracts';
import { checkConnection, resolvePorts, type ConnectRejection } from '@nodeinfinite/flow-rules';
import { ArrowLeft, ArrowRight, Unlink } from 'lucide-react';
import { useRef, useState } from 'react';

import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { SearchableList } from '../../../components/ui/SearchableList';
import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { Tabs } from '../../../components/ui/Tabs';
import { useToast } from '../../../components/ui/toast';
import { undoToastAction } from '../../../components/ui/undo-toast-action';
import { t } from '../../../i18n/t';
import { useFlowSnapshot, type FlowSnapshot, type FlowStore } from '../../flow-document';
import { normalizeSearchText } from '../../node-catalog';
import { connectPorts, describeCommandFailure } from '../model/canvas-commands';
import { focusTarget } from './NodePalette';

export type ConnectionsTab = 'list' | 'connect';
export type ConnectionsDialogProps = {
  store: FlowStore;
  catalog: CatalogIndex;
  nodeId: NodeId;
  initialPort?: string;
  initialTab?: ConnectionsTab;
  onClose: () => void;
};

type ConnectionRow = { readonly edgeId: EdgeId; readonly text: string; readonly direction: 'in' | 'out' };
type PortOption = { readonly name: string; readonly label: string };
type Candidate = {
  readonly node: FlowNode;
  readonly targetPort: string;
  readonly rejection: ConnectRejection | null;
};

const REJECTION_REASONS: Readonly<Record<ConnectRejection, () => string>> = {
  WOULD_CREATE_CYCLE: () => t('flowEditor.connections.reason.cycle'),
  DUPLICATE: () => t('flowEditor.connections.reason.duplicate'),
  SAME_NODE: () => t('flowEditor.connections.reason.sameNode'),
  TARGET_IS_TRIGGER: () => t('flowEditor.connections.reason.trigger'),
  UNKNOWN_TARGET_PORT: () => t('flowEditor.connections.reason.noInput'),
  UNKNOWN_SOURCE_PORT: () => t('flowEditor.connections.reason.noOutput'),
  NODE_NOT_FOUND: () => t('flowEditor.connections.reason.missing'),
};

function outputOptions(catalog: CatalogIndex, node: FlowNode): readonly PortOption[] {
  const nodeType = catalog.getNodeType(node.type, node.typeVersion);
  if (nodeType === undefined) return [];
  return resolvePorts(nodeType, node).outputs.map((port) => ({
    name: port.name,
    label:
      port.label ??
      (port.name === MAIN_PORT
        ? t('flowEditor.port.mainOutput')
        : port.name === ERROR_PORT
          ? t('flowEditor.port.error')
          : port.name),
  }));
}

/** «Conexiones…»: ver y quitar las conexiones del nodo y conectarlo sin arrastrar (docs/12 §10.5, WCAG 2.5.7). */
export function ConnectionsDialog({
  store,
  catalog,
  nodeId,
  initialPort,
  initialTab,
  onClose,
}: ConnectionsDialogProps) {
  const snapshot = useFlowSnapshot(store);
  const showToast = useToast();
  const node = snapshot.nodesById.get(nodeId);
  const readOnly = snapshot.readOnly;
  const [tab, setTab] = useState<ConnectionsTab>(() =>
    readOnly ? 'list' : (initialTab ?? (initialPort !== undefined ? 'connect' : 'list')),
  );
  const [port, setPort] = useState<string | null>(initialPort ?? null);
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLElement | null>(null);

  if (node === undefined) {
    return (
      <Dialog open onClose={onClose} title={t('flowEditor.connections.missingTitle')} size="md">
        <p className="text-sm text-muted-foreground">{t('flowEditor.connections.missingBody')}</p>
      </Dialog>
    );
  }

  const outputs = outputOptions(catalog, node);
  const portLabel = (name: string) => outputs.find((option) => option.name === name)?.label ?? name;
  const selectedPort =
    port !== null && outputs.some((option) => option.name === port) ? port : (outputs[0]?.name ?? null);

  const removeEdge = (edgeId: EdgeId) => {
    if (store.removeEdges([edgeId]) === 0) return;
    const step = store.latestStep('flowEditor');
    showToast(t('flowEditor.toast.disconnected'), {
      action: undoToastAction(t('flowEditor.toast.undo'), () => store.undoStep(step), showToast),
    });
  };

  const connectTo = (candidate: Candidate) => {
    if (selectedPort === null) return;
    const result = connectPorts(
      store,
      catalog,
      { nodeId: node.id, port: selectedPort },
      { nodeId: candidate.node.id, port: candidate.targetPort },
    );
    if (!result.ok) {
      showToast(describeCommandFailure(result.error), { tone: 'warning' });
      return;
    }
    const step = store.latestStep('flowEditor');
    showToast(t('flowEditor.toast.connected', { source: node.label, target: candidate.node.label }), {
      action: undoToastAction(t('flowEditor.toast.undo'), () => store.undoStep(step), showToast),
    });
  };

  const tabs = [
    { id: 'list', label: t('flowEditor.connections.tab.list') },
    ...(readOnly ? [] : [{ id: 'connect', label: t('flowEditor.connections.tab.connect') }]),
  ];

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('flowEditor.connections.title', { node: node.label })}
      size="md"
      {...(tab === 'connect' ? { initialFocusRef: searchRef } : {})}
    >
      <div ref={(element) => focusTarget(searchRef, element)} className="contents">
        <Tabs
          label={t('flowEditor.connections.tabsLabel')}
          tabs={tabs}
          selectedId={tab}
          onSelect={(id) => setTab(id === 'connect' ? 'connect' : 'list')}
          renderPanel={(id) =>
            id === 'connect' ? (
              <ConnectPanel
                snapshot={snapshot}
                catalog={catalog}
                node={node}
                outputs={outputs}
                selectedPort={selectedPort}
                onPortChange={setPort}
                query={query}
                onQueryChange={setQuery}
                onConnect={connectTo}
              />
            ) : (
              <ConnectionList
                snapshot={snapshot}
                node={node}
                readOnly={readOnly}
                manyOutputs={outputs.length > 1}
                portLabel={portLabel}
                onRemove={removeEdge}
              />
            )
          }
        />
      </div>
    </Dialog>
  );
}

function ConnectionList({
  snapshot,
  node,
  readOnly,
  manyOutputs,
  portLabel,
  onRemove,
}: {
  snapshot: FlowSnapshot;
  node: FlowNode;
  readOnly: boolean;
  manyOutputs: boolean;
  portLabel: (port: string) => string;
  onRemove: (edgeId: EdgeId) => void;
}) {
  const rows = snapshot.definition.edges.flatMap((edge): ConnectionRow[] => {
    if (edge.source.nodeId === node.id) {
      const target = snapshot.nodesById.get(edge.target.nodeId);
      if (!target) return [];
      const text = manyOutputs
        ? t('flowEditor.connections.outgoingPort', { port: portLabel(edge.source.port), node: target.label })
        : t('flowEditor.connections.outgoing', { node: target.label });
      return [{ edgeId: edge.id, text, direction: 'out' }];
    }
    if (edge.target.nodeId === node.id) {
      const source = snapshot.nodesById.get(edge.source.nodeId);
      if (!source) return [];
      return [
        {
          edgeId: edge.id,
          text: t('flowEditor.connections.incoming', { node: source.label }),
          direction: 'in',
        },
      ];
    }
    return [];
  });

  if (rows.length === 0)
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">{t('flowEditor.connections.none')}</p>
    );

  return (
    <ul className="flex flex-col gap-1 py-2">
      {rows.map((row) => {
        const Icon = row.direction === 'out' ? ArrowRight : ArrowLeft;
        return (
          <li
            key={row.edgeId}
            className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-muted"
          >
            <Icon aria-hidden="true" size={16} className="shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1">{row.text}</span>
            {!readOnly && (
              <Button
                size="sm"
                variant="ghost"
                icon={<Unlink aria-hidden="true" size={16} />}
                aria-label={t('flowEditor.connections.removeLabel', { connection: row.text })}
                onClick={() => onRemove(row.edgeId)}
              >
                {t('flowEditor.connections.remove')}
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function ConnectPanel({
  snapshot,
  catalog,
  node,
  outputs,
  selectedPort,
  onPortChange,
  query,
  onQueryChange,
  onConnect,
}: {
  snapshot: FlowSnapshot;
  catalog: CatalogIndex;
  node: FlowNode;
  outputs: readonly PortOption[];
  selectedPort: string | null;
  onPortChange: (port: string) => void;
  query: string;
  onQueryChange: (query: string) => void;
  onConnect: (candidate: Candidate) => void;
}) {
  if (selectedPort === null)
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        {t('flowEditor.connections.noOutputs')}
      </p>
    );

  const words = normalizeSearchText(query);
  const candidates = snapshot.definition.nodes
    .flatMap((target): Candidate[] => {
      const targetType = catalog.getNodeType(target.type, target.typeVersion);
      const inputs = targetType === undefined ? [] : resolvePorts(targetType, target).inputs;
      if (inputs.length === 0 && targetType?.category !== 'trigger' && target.id !== node.id) return [];
      const targetPort = inputs[0]?.name ?? MAIN_PORT;
      const check = checkConnection(
        snapshot.definition,
        catalog,
        { nodeId: node.id, port: selectedPort },
        { nodeId: target.id, port: targetPort },
      );
      return [{ node: target, targetPort, rejection: check.ok ? null : check.error }];
    })
    .filter((candidate) => {
      const text = normalizeSearchText(
        `${candidate.node.label} ${candidate.node.key.replaceAll('_', ' ')}`,
      ).join(' ');
      return words.every((word) => text.includes(word));
    })
    .sort((a, b) => a.node.label.localeCompare(b.node.label, 'es') || (a.node.id < b.node.id ? -1 : 1));

  return (
    <div className="flex flex-col gap-3 pt-3">
      {outputs.length > 1 && (
        <SegmentedControl
          label={t('flowEditor.connections.outputLabel')}
          options={outputs.map((option) => ({ value: option.name, label: option.label }))}
          value={selectedPort}
          onChange={onPortChange}
          size="sm"
        />
      )}
      <SearchableList<Candidate>
        label={t('flowEditor.connections.searchLabel')}
        placeholder={t('flowEditor.connections.searchPlaceholder')}
        query={query}
        onQueryChange={onQueryChange}
        groups={[{ id: 'nodes', label: t('flowEditor.connections.targets'), items: candidates }]}
        getItemId={(candidate) => candidate.node.id}
        isItemDisabled={(candidate) => candidate.rejection !== null}
        getDisabledReason={(candidate) =>
          candidate.rejection === null ? undefined : REJECTION_REASONS[candidate.rejection]()
        }
        renderItem={(candidate) => (
          <div className="min-w-0">
            <p className="truncate font-medium">{candidate.node.label}</p>
            <p className="truncate font-mono text-xs text-muted-foreground">{candidate.node.key}</p>
          </div>
        )}
        onSelect={onConnect}
        emptyMessage={t('flowEditor.connections.noTargets')}
      />
    </div>
  );
}
