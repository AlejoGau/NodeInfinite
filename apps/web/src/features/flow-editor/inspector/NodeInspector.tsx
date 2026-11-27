import type { CatalogIndex, NodeId, ParameterPath } from '@nodeinfinite/contracts';
import type { FlowValidationResult, SuggestedEdge } from '@nodeinfinite/flow-rules';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';

import { Tabs } from '../../../components/ui/Tabs';
import { t } from '../../../i18n/t';
import { cx } from '../../../shared/dom';
import type { PresenceState } from '../../../shared/use-presence';
import { useFlowSnapshot, type FlowSnapshot, type FlowStore } from '../../flow-document';
import { BindingSection } from './BindingSection';
import { pickerScope } from './data-picker-model';
import { DataTab } from './DataTab';
import { NodeIdentity } from './NodeIdentity';
import { ParametersTab } from './ParametersTab';
import type { ChipNodeLookup } from './ReferenceChips';
import { pathKeyOf } from './schema-form-model';
import { SettingsTab } from './SettingsTab';

export { SelectionSummary, type SelectionSummaryProps } from './SelectionSummary';

export type InspectorTab = 'parameters' | 'data' | 'settings';
export type InspectorFocus = { readonly parameterPath?: ParameterPath; readonly tab?: InspectorTab; readonly nonce: number };
export type NodeInspectorProps = {
  presence: PresenceState;
  store: FlowStore;
  catalog: CatalogIndex;
  validation: FlowValidationResult;
  nodeId: NodeId;
  board: {
    readonly label: (elementId: string) => string | undefined;
    readonly unboundSteps: readonly { readonly id: string; readonly label: string }[];
    readonly suggestedEdges: readonly SuggestedEdge[];
  };
  focus: InspectorFocus | null;
  readOnly: boolean;
  /** Devuelve el foco al nodo. */
  onClose: () => void;
  onShowInBoard: (elementId: string) => void;
  onDeleteNode: (nodeId: NodeId) => void;
  onOpenConnections: (nodeId: NodeId) => void;
  /** Dentro del panel del paso (ADR-0017): ocupa el ancho del panel, debajo del flujo chico, sin animación propia. */
  embedded?: boolean | undefined;
};

const TAB_IDS: readonly InspectorTab[] = ['parameters', 'data', 'settings'];

function isInspectorTab(id: string): id is InspectorTab {
  return (TAB_IDS as readonly string[]).includes(id);
}

/** La pestaña que pide un foco: la suya, o Parámetros si trae un camino. */
function focusTab(focus: InspectorFocus): InspectorTab {
  return focus.tab ?? 'parameters';
}

/** Un chip necesita el label y la categoría del nodo de una clave. */
function chipLookup(snapshot: FlowSnapshot, catalog: CatalogIndex): ChipNodeLookup {
  return (key) => {
    const nodeId = snapshot.nodeIdByKey.get(key);
    const node = nodeId === undefined ? undefined : snapshot.nodesById.get(nodeId);
    if (node === undefined) return undefined;
    const nodeType = catalog.getNodeType(node.type, node.typeVersion);
    return {
      label: node.label,
      ...(nodeType !== undefined && { category: nodeType.category, icon: nodeType.display.icon }),
    };
  };
}

/**
 * Busca el campo del camino (o el del camino más cercano que exista), despliega «Opciones avanzadas» si hace falta y
 * enfoca su primer control. Solo toca el DOM.
 */
function focusParameter(container: HTMLElement, pathKey: string): void {
  const segments = pathKey.split('.');
  for (let length = segments.length; length > 0; length--) {
    const key = segments.slice(0, length).join('.');
    const field = [...container.querySelectorAll<HTMLElement>('[data-parameter-path]')].find(
      (element) => element.dataset.parameterPath === key,
    );
    if (field === undefined) continue;
    const details = field.closest('details');
    if (details !== null) details.open = true;
    // El control del campo antes que los botones del modo (Fijo | Expresión).
    const control =
      field.querySelector<HTMLElement>('input, textarea, select') ?? field.querySelector<HTMLElement>('button');
    (control ?? field).focus();
    field.scrollIntoView?.({ block: 'nearest' });
    return;
  }
}

/** El inspector del nodo (docs/12-vista-tecnica.md §10.6): `<aside>` con encabezado, pestañas y pie. */
export function NodeInspector(props: NodeInspectorProps) {
  const { presence, store, nodeId, onClose, embedded = false } = props;
  const snapshot = useFlowSnapshot(store);
  const node = snapshot.nodesById.get(nodeId);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    // Los popovers, las sugerencias y la edición de la clave manejan su propio Esc.
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    onClose();
  };

  return (
    <aside
      aria-label={t('inspector.label')}
      onKeyDown={onKeyDown}
      className={cx(
        embedded
          ? 'flex w-full flex-col border-t border-border bg-surface text-foreground'
          : cx(
              presence === 'leaving' ? 'nf-panel-out' : 'nf-panel-in',
              'flex h-full w-96 max-w-full min-h-0 flex-col overflow-y-auto border-l border-border bg-surface text-foreground',
            ),
      )}
    >
      {node === undefined ? (
        <p className="p-4 text-sm text-muted-foreground">{t('inspector.nodeMissing')}</p>
      ) : (
        <InspectorContent key={nodeId} {...props} snapshot={snapshot} />
      )}
    </aside>
  );
}

function InspectorContent({
  store,
  catalog,
  validation,
  nodeId,
  board,
  focus,
  readOnly: readOnlyProp,
  onClose,
  onShowInBoard,
  onDeleteNode,
  onOpenConnections,
  snapshot,
}: NodeInspectorProps & { snapshot: FlowSnapshot }) {
  const idPrefix = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [chosen, setChosen] = useState<{ readonly tab: InspectorTab; readonly forNonce: number | null }>(() => ({
    tab: focus === null ? 'parameters' : focusTab(focus),
    forNonce: focus?.nonce ?? null,
  }));
  // Un foco nuevo (otro nonce) manda hasta que la persona elija otra pestaña.
  const selectedTab = focus !== null && chosen.forNonce !== focus.nonce ? focusTab(focus) : chosen.tab;
  const node = snapshot.nodesById.get(nodeId);
  const nodeType = node === undefined ? undefined : catalog.getNodeType(node.type, node.typeVersion);
  const readOnly = readOnlyProp || snapshot.readOnly;
  const lookupNode = useMemo(() => chipLookup(snapshot, catalog), [snapshot, catalog]);
  const scope = useMemo(
    () => pickerScope(snapshot.definition, nodeId, catalog, validation.ancestry),
    [snapshot.definition, nodeId, catalog, validation.ancestry],
  );
  const errorCount = (validation.byNodeId.get(nodeId) ?? []).filter(
    (diagnostic) => diagnostic.severity === 'error',
  ).length;
  const focusPathKey = focus?.parameterPath !== undefined ? pathKeyOf(focus.parameterPath) : null;
  const focusNonce = focus?.nonce ?? null;

  // Solo cuando llega un foco nuevo (otro nonce): abre la pestaña (arriba), despliega y enfoca el campo.
  useEffect(() => {
    const container = containerRef.current;
    if (focusNonce === null || focusPathKey === null || container === null) return;
    focusParameter(container, focusPathKey);
  }, [focusNonce, focusPathKey]);

  if (node === undefined) return null;

  return (
    <div ref={containerRef} className="flex min-h-0 flex-1 flex-col">
      <NodeIdentity
        store={store}
        snapshot={snapshot}
        node={node}
        nodeType={nodeType}
        lookupNode={lookupNode}
        idPrefix={idPrefix}
        readOnly={readOnly}
        onClose={onClose}
      />
      {snapshot.readOnly && <p className="bg-surface-muted px-4 py-2 text-sm text-foreground">{t('inspector.readOnly')}</p>}
      <div className="min-h-0 flex-1">
        <Tabs
          label={t('inspector.tabs.label')}
          selectedId={selectedTab}
          onSelect={(id) => {
            if (isInspectorTab(id)) setChosen({ tab: id, forNonce: focusNonce });
          }}
          tabs={[
            {
              id: 'parameters',
              label: t('inspector.tabs.parameters'),
              ...(errorCount > 0 && { badge: String(errorCount) }),
            },
            { id: 'data', label: t('inspector.tabs.data') },
            { id: 'settings', label: t('inspector.tabs.settings') },
          ]}
          renderPanel={(id) => {
            if (nodeType === undefined) {
              return <p className="p-4 text-sm text-muted-foreground">{t('inspector.unknownType', { type: node.type })}</p>;
            }
            if (id === 'data') return <DataTab node={node} nodeType={nodeType} />;
            if (id === 'settings') {
              return (
                <SettingsTab
                  store={store}
                  catalog={catalog}
                  node={node}
                  nodeType={nodeType}
                  idPrefix={idPrefix}
                  readOnly={readOnly}
                />
              );
            }
            return (
              <ParametersTab
                store={store}
                catalog={catalog}
                node={node}
                nodeType={nodeType}
                validation={validation}
                scope={scope}
                lookupNode={lookupNode}
                idPrefix={idPrefix}
                focusPathKey={focusPathKey}
                readOnly={readOnly}
              />
            );
          }}
        />
      </div>
      <BindingSection
        store={store}
        catalog={catalog}
        snapshot={snapshot}
        nodeId={nodeId}
        board={board}
        idPrefix={idPrefix}
        readOnly={readOnly}
        onShowInBoard={onShowInBoard}
        onDeleteNode={onDeleteNode}
        onOpenConnections={onOpenConnections}
      />
    </div>
  );
}
