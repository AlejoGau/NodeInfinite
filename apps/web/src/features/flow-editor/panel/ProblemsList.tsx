import type {
  CatalogIndex,
  DiagnosticFix,
  EdgeId,
  FlowDiagnostic,
  NodeId,
  ParameterPath,
} from '@nodeinfinite/contracts';
import { parameterLabelAt, type FlowValidationResult } from '@nodeinfinite/flow-rules';
import { CircleCheck, CircleX, TriangleAlert } from 'lucide-react';
import { useId } from 'react';

import { Button } from '../../../components/ui/Button';
import { describeDiagnostic, type DiagnosticContext } from '../../../i18n/describe-diagnostic';
import { diagnosticSeverityLabels } from '../../../i18n/es';
import { t } from '../../../i18n/t';
import { cx } from '../../../shared/dom';
import type { FlowSnapshot } from '../../flow-document';

export type ProblemsListProps = {
  snapshot: FlowSnapshot;
  catalog: CatalogIndex;
  validation: FlowValidationResult;
  onGoToNode: (nodeId: NodeId, parameterPath?: ParameterPath) => void;
  onGoToEdge: (edgeId: EdgeId) => void;
  onApplyFix: (fix: DiagnosticFix) => void;
  onShowInBoard: (elementId: string) => void;
};

type ProblemGroup = {
  readonly id: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly diagnostics: FlowDiagnostic[];
};

/** Texto del botón de cada arreglo (docs/12-vista-tecnica.md §10.7). */
export function fixLabel(fix: DiagnosticFix): string {
  switch (fix.kind) {
    case 'removeEdge':
      return t('flowPanel.fix.removeEdge');
    case 'replaceReference':
      return t('flowPanel.fix.replaceReference', { key: fix.toKey });
    case 'convertToExpression':
      return t('flowPanel.fix.convertToExpression');
    case 'editKey':
      return t('flowPanel.fix.editKey');
    case 'addTrigger':
      return t('flowPanel.fix.addTrigger');
    case 'unbindElement':
      return t('flowPanel.fix.unbindElement');
    case 'pruneBinding':
      return t('flowPanel.fix.pruneBinding');
  }
}

/** «Proceso» primero y después un grupo por nodo, en el orden de validation.diagnostics. */
function groupDiagnostics(snapshot: FlowSnapshot, catalog: CatalogIndex, validation: FlowValidationResult) {
  const groups = new Map<string, ProblemGroup>();
  const groupFor = (diagnostic: FlowDiagnostic): ProblemGroup => {
    const target = diagnostic.target;
    const id =
      target.kind === 'node' ? `node:${target.nodeId}` : target.kind === 'flow' ? 'flow' : `${target.kind}s`;
    const existing = groups.get(id);
    if (existing) return existing;
    let group: ProblemGroup;
    if (target.kind === 'node') {
      const node = snapshot.nodesById.get(target.nodeId);
      const nodeType = node && catalog.getNodeType(node.type, node.typeVersion);
      group = {
        id,
        title: node?.label ?? target.nodeId,
        diagnostics: [],
        ...(node ? { subtitle: nodeType?.display.name ?? node.type } : {}),
      };
    } else {
      const titles = {
        flow: t('flowPanel.problems.group.flow'),
        edge: t('flowPanel.problems.group.edges'),
        binding: t('flowPanel.problems.group.bindings'),
      };
      group = { id, title: titles[target.kind], diagnostics: [] };
    }
    groups.set(id, group);
    return group;
  };
  for (const diagnostic of validation.flowLevel) groupFor(diagnostic).diagnostics.push(diagnostic);
  for (const diagnostic of validation.diagnostics) {
    if (diagnostic.target.kind !== 'flow') groupFor(diagnostic).diagnostics.push(diagnostic);
  }
  return [...groups.values()];
}

function contextFor(
  snapshot: FlowSnapshot,
  catalog: CatalogIndex,
  diagnostic: FlowDiagnostic,
): DiagnosticContext {
  const target = diagnostic.target;
  if (target.kind !== 'node') return {};
  const node = snapshot.nodesById.get(target.nodeId);
  if (!node) return {};
  const nodeType = catalog.getNodeType(node.type, node.typeVersion);
  const path = target.parameterPath;
  const field = nodeType && path && path.length > 0 ? parameterLabelAt(nodeType.parameters, path) : undefined;
  return { node: node.label, ...(field ? { field } : {}) };
}

export function ProblemsList({
  snapshot,
  catalog,
  validation,
  onGoToNode,
  onGoToEdge,
  onApplyFix,
  onShowInBoard,
}: ProblemsListProps) {
  const groups = groupDiagnostics(snapshot, catalog, validation);
  if (groups.length === 0) {
    return (
      <p className="flex items-center gap-2 p-4 text-sm">
        <CircleCheck aria-hidden="true" size={18} className="shrink-0 text-success" />
        {t('flowPanel.problems.none')}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3 p-3">
      {groups.map((group) => (
        <section key={group.id} aria-label={group.title}>
          <h3 className="px-1 text-sm font-semibold">
            {group.title}
            {group.subtitle !== undefined && (
              <span className="ml-2 font-normal text-muted-foreground">{group.subtitle}</span>
            )}
          </h3>
          <ul className="mt-1 flex flex-col">
            {group.diagnostics.map((diagnostic) => (
              <ProblemRow
                key={diagnostic.id}
                diagnostic={diagnostic}
                text={describeDiagnostic(diagnostic, contextFor(snapshot, catalog, diagnostic))}
                onGoToNode={onGoToNode}
                onGoToEdge={onGoToEdge}
                onApplyFix={onApplyFix}
                onShowInBoard={onShowInBoard}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function ProblemRow({
  diagnostic,
  text,
  onGoToNode,
  onGoToEdge,
  onApplyFix,
  onShowInBoard,
}: {
  diagnostic: FlowDiagnostic;
  text: string;
  onGoToNode: ProblemsListProps['onGoToNode'];
  onGoToEdge: ProblemsListProps['onGoToEdge'];
  onApplyFix: ProblemsListProps['onApplyFix'];
  onShowInBoard: ProblemsListProps['onShowInBoard'];
}) {
  const textId = useId();
  const isError = diagnostic.severity === 'error';
  const Icon = isError ? CircleX : TriangleAlert;
  const target = diagnostic.target;
  const fix = diagnostic.fix;
  const actionProps = { size: 'sm', variant: 'ghost', 'aria-describedby': textId } as const;

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-1 py-1 hover:bg-surface-muted">
      <Icon
        aria-hidden="true"
        size={16}
        className={cx('shrink-0', isError ? 'text-danger' : 'text-warning')}
      />
      <span id={textId} className="min-w-0 flex-1 text-sm">
        <span className="sr-only">{diagnosticSeverityLabels[diagnostic.severity]}: </span>
        {text}
      </span>
      <span className="flex shrink-0 flex-wrap gap-1">
        {target.kind === 'node' && (
          <Button {...actionProps} onClick={() => onGoToNode(target.nodeId, target.parameterPath)}>
            {t('flowPanel.problems.goTo')}
          </Button>
        )}
        {target.kind === 'edge' && (
          <>
            <Button {...actionProps} onClick={() => onGoToEdge(target.edgeId)}>
              {t('flowPanel.problems.view')}
            </Button>
            {fix?.kind !== 'removeEdge' && (
              <Button
                {...actionProps}
                onClick={() => onApplyFix({ kind: 'removeEdge', edgeId: target.edgeId })}
              >
                {t('flowPanel.fix.removeEdge')}
              </Button>
            )}
          </>
        )}
        {target.kind === 'binding' && (
          <>
            <Button {...actionProps} onClick={() => onShowInBoard(target.elementId)}>
              {t('flowPanel.problems.showInBoard')}
            </Button>
            {fix?.kind !== 'unbindElement' && (
              <Button
                {...actionProps}
                onClick={() => onApplyFix({ kind: 'unbindElement', elementId: target.elementId })}
              >
                {t('flowPanel.fix.unbindElement')}
              </Button>
            )}
          </>
        )}
        {fix && (
          <Button {...actionProps} variant="secondary" onClick={() => onApplyFix(fix)}>
            {fixLabel(fix)}
          </Button>
        )}
      </span>
    </li>
  );
}
