import { useUpdateNodeInternals, type NodeProps } from '@xyflow/react';
import { CircleHelp, CircleSlash, CircleX, Link, TriangleAlert } from 'lucide-react';
import { memo, useEffect } from 'react';

import { t } from '../../../i18n/t';
import { cx } from '../../../shared/dom';
import { CategoryTile } from '../../node-catalog';
import { useNodeIssueSummary, type NodeIssueSummary } from '../model/flow-validation-service';
import { describeIssues, type FlowCanvasNode } from './flow-canvas-adapter';
import { useFlowCanvasUi } from './flow-canvas-ui-context';
import { NodeActionsToolbar } from './NodeActionsToolbar';
import { InputHandles, OutputHandles } from './PortHandles';

/** Tarjeta de un nodo en el lienzo técnico (docs/12-vista-tecnica.md §10.3). */
export const FlowNodeCard = memo(function FlowNodeCard({ id, data, selected }: NodeProps<FlowCanvasNode>) {
  const ui = useFlowCanvasUi();
  const { node, nodeType, inputs, outputs, portsKey, boundElementId, entering } = data;
  const issues = useNodeIssueSummary(ui.validation, node.id);
  const updateNodeInternals = useUpdateNodeInternals();

  // Los puertos dinámicos cambian el lugar de los handles: xyflow tiene que volver a medirlos.
  useEffect(() => {
    updateNodeInternals(id);
  }, [id, portsKey, updateNodeInternals]);

  const isTrigger = nodeType?.category === 'trigger';
  const bindingLabel = ui.bindingLabels.get(node.id);

  return (
    <div
      className={cx(
        'nf-flow-node relative w-[248px] border border-border bg-surface p-3 text-foreground shadow-raised',
        isTrigger ? 'rounded-l-[28px] rounded-r-lg' : 'rounded-lg',
        selected && 'ring-2 ring-ring ring-offset-2 ring-offset-flow-canvas',
        node.disabled === true && 'opacity-60',
        entering && 'nf-pop',
      )}
    >
      <InputHandles nodeLabel={node.label} inputs={inputs} />

      <div className="flex items-start gap-3">
        {nodeType ? (
          <CategoryTile category={nodeType.category} icon={nodeType.display.icon} size="lg" />
        ) : (
          <span
            aria-hidden="true"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-category-subprocess text-category-foreground"
          >
            <CircleHelp size={20} />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-sm font-semibold break-words">{node.label}</p>
          <p className="nf-node-detail truncate text-xs text-muted-foreground">
            {nodeType
              ? nodeType.display.name
              : t('flowEditor.node.unknownType', { type: node.type, version: node.typeVersion })}
          </p>
        </div>
        <IssueBadge issues={issues} />
      </div>

      {bindingLabel !== undefined && (
        <p className="nf-node-detail mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Link aria-hidden="true" size={12} className="shrink-0" />
          <span className="truncate">{t('flowEditor.node.binding', { label: bindingLabel })}</span>
        </p>
      )}

      {node.disabled === true && (
        <p className="mt-2 inline-flex items-center gap-1 rounded-md bg-surface-muted px-1.5 py-0.5 text-xs font-medium">
          <CircleSlash aria-hidden="true" size={12} />
          {t('flowEditor.node.disabled')}
        </p>
      )}

      <OutputHandles
        nodeId={node.id}
        nodeLabel={node.label}
        outputs={outputs}
        selected={selected}
        readOnly={ui.readOnly}
        onAddAfter={ui.addAfter}
      />

      <NodeActionsToolbar
        visible={selected && ui.singleSelection}
        readOnly={ui.readOnly}
        bound={boundElementId !== null}
        onOpen={() => ui.openInspector(node.id)}
        onConnections={() => ui.openConnections(node.id)}
        onShowInBoard={() => {
          if (boundElementId !== null) ui.showInBoard(boundElementId);
        }}
        onDelete={() => ui.remove(node.id)}
      />
    </div>
  );
});

/** Errores con CircleX y la cantidad; solo advertencias, TriangleAlert. Siempre con texto para lectores de pantalla. */
function IssueBadge({ issues }: { issues: NodeIssueSummary }) {
  if (issues.errors === 0 && issues.warnings === 0) return null;
  const hasErrors = issues.errors > 0;
  const Icon = hasErrors ? CircleX : TriangleAlert;
  return (
    <span
      className={cx(
        'nf-pop inline-flex shrink-0 items-center gap-1 text-xs font-semibold',
        hasErrors ? 'text-danger' : 'text-warning',
      )}
    >
      <Icon aria-hidden="true" size={16} />
      <span aria-hidden="true">{hasErrors ? issues.errors : issues.warnings}</span>
      <span className="sr-only">{describeIssues(issues)}</span>
    </span>
  );
}
