import type { CatalogIndex, DiagnosticFix, EdgeId, NodeId, ParameterPath } from '@nodeinfinite/contracts';
import type { FlowValidationResult } from '@nodeinfinite/flow-rules';
import { ChevronDown, ChevronUp, CircleX, TriangleAlert } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, type KeyboardEvent, type ReactNode } from 'react';

import { IconButton } from '../../../components/ui/IconButton';
import { useAnnounce } from '../../../components/ui/toast';
import { t } from '../../../i18n/t';
import { cx } from '../../../shared/dom';
import type { FlowSnapshot } from '../../flow-document';
import { pendingCount, type PendingItem } from '../model/pending-items';
import { buildStepsOutline } from '../model/steps-outline';
import { PendingList } from './PendingList';
import { ProblemsList } from './ProblemsList';
import { StepListView } from './StepListView';

export type DiagnosticsTab = 'problems' | 'pending' | 'steps';
export type DiagnosticsPanelProps = {
  snapshot: FlowSnapshot;
  catalog: CatalogIndex;
  validation: FlowValidationResult;
  pending: readonly PendingItem[];
  expanded: boolean;
  tab: DiagnosticsTab;
  onExpandedChange: (expanded: boolean) => void;
  onTabChange: (tab: DiagnosticsTab) => void;
  onGoToNode: (nodeId: NodeId, parameterPath?: ParameterPath) => void;
  onGoToEdge: (edgeId: EdgeId) => void;
  onApplyFix: (fix: DiagnosticFix) => void;
  onShowInBoard: (elementId: string) => void;
  onConvertElement: (elementId: string) => void;
  onOpenConnections: (nodeId: NodeId) => void;
};

/** Agrupa los cambios de totales: se anuncia el último después de 1 s sin cambios. */
export const ANNOUNCE_DELAY_MS = 1000;
const TABS: readonly DiagnosticsTab[] = ['problems', 'pending', 'steps'];

export function describeTotals(errorCount: number, warningCount: number): string {
  const errors =
    errorCount === 1 ? t('flowPanel.totals.oneError') : t('flowPanel.totals.errors', { count: errorCount });
  const warnings =
    warningCount === 1
      ? t('flowPanel.totals.oneWarning')
      : t('flowPanel.totals.warnings', { count: warningCount });
  return t('flowPanel.totals.announce', { errors, warnings });
}

/** Panel inferior de la vista técnica (docs/12-vista-tecnica.md §10.7): Problemas, Pendientes y Lista de pasos. */
export function DiagnosticsPanel({
  snapshot,
  catalog,
  validation,
  pending,
  expanded,
  tab,
  onExpandedChange,
  onTabChange,
  onGoToNode,
  onGoToEdge,
  onApplyFix,
  onShowInBoard,
  onConvertElement,
  onOpenConnections,
}: DiagnosticsPanelProps) {
  const baseId = useId();
  const panelId = `${baseId}-panel`;
  const tabId = (id: DiagnosticsTab) => `${baseId}-tab-${id}`;
  const tabButtons = useRef(new Map<DiagnosticsTab, HTMLButtonElement>());
  const announce = useAnnounce();
  const announced = useRef<string | null>(null);
  const { errorCount, warningCount } = validation;

  useEffect(() => {
    const text = describeTotals(errorCount, warningCount);
    if (announced.current === null) {
      announced.current = text;
      return;
    }
    if (announced.current === text) return;
    const timer = window.setTimeout(() => {
      announced.current = text;
      announce(text);
    }, ANNOUNCE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [errorCount, warningCount, announce]);

  const steps = useMemo(
    () => (tab === 'steps' && expanded ? buildStepsOutline(snapshot, catalog, validation) : []),
    [tab, expanded, snapshot, catalog, validation],
  );

  const select = (next: DiagnosticsTab) => {
    onTabChange(next);
    if (!expanded) onExpandedChange(true);
  };

  const onTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = TABS.indexOf(tab);
    let next: DiagnosticsTab | undefined;
    if (event.key === 'ArrowRight') next = TABS[(index + 1) % TABS.length];
    else if (event.key === 'ArrowLeft') next = TABS[(index - 1 + TABS.length) % TABS.length];
    else if (event.key === 'Home') next = TABS[0];
    else if (event.key === 'End') next = TABS[TABS.length - 1];
    if (next === undefined) return;
    event.preventDefault();
    onTabChange(next);
    tabButtons.current.get(next)?.focus();
  };

  const pendingTotal = pendingCount(pending);
  const tabLabels: Readonly<Record<DiagnosticsTab, ReactNode>> = {
    problems: (
      <>
        {t('flowPanel.tab.problems')}
        {errorCount > 0 && (
          <span className="inline-flex items-center gap-0.5 text-danger">
            <CircleX aria-hidden="true" size={14} />
            {errorCount}
          </span>
        )}
        {warningCount > 0 && (
          <span className="inline-flex items-center gap-0.5 text-warning">
            <TriangleAlert aria-hidden="true" size={14} />
            {warningCount}
          </span>
        )}
        <span className="sr-only">{describeTotals(errorCount, warningCount)}</span>
      </>
    ),
    pending: (
      <>
        {t('flowPanel.tab.pending')}
        {pendingTotal > 0 && (
          <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs font-semibold text-foreground">
            {pendingTotal}
          </span>
        )}
      </>
    ),
    steps: t('flowPanel.tab.steps'),
  };

  return (
    <section
      aria-label={t('flowPanel.label')}
      className="flex shrink-0 flex-col border-t border-border bg-surface text-foreground"
    >
      <div className="flex h-10 items-center gap-2 px-2">
        <div
          role="tablist"
          aria-label={t('flowPanel.tabsLabel')}
          onKeyDown={onTabKeyDown}
          className="flex min-w-0 flex-1 items-center gap-1"
        >
          {TABS.map((id) => {
            const selected = id === tab;
            return (
              <button
                key={id}
                ref={(element) => {
                  if (element) tabButtons.current.set(id, element);
                  else tabButtons.current.delete(id);
                }}
                type="button"
                role="tab"
                id={tabId(id)}
                aria-selected={selected}
                aria-controls={expanded ? panelId : undefined}
                tabIndex={selected ? 0 : -1}
                onClick={() => select(id)}
                className={cx(
                  'inline-flex h-8 items-center gap-2 rounded-md px-3 text-sm font-semibold transition-colors duration-150',
                  selected && expanded
                    ? 'bg-surface-muted text-foreground'
                    : 'text-muted-foreground hover:bg-surface-muted hover:text-foreground',
                )}
              >
                {tabLabels[id]}
              </button>
            );
          })}
        </div>
        <IconButton
          size="sm"
          label={expanded ? t('flowPanel.collapse') : t('flowPanel.expand')}
          aria-expanded={expanded}
          aria-controls={expanded ? panelId : undefined}
          icon={expanded ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
          onClick={() => onExpandedChange(!expanded)}
        />
      </div>
      {expanded && (
        <div
          id={panelId}
          role="tabpanel"
          aria-labelledby={tabId(tab)}
          tabIndex={0}
          className="nf-sheet-in h-[260px] overflow-y-auto border-t border-border"
        >
          {tab === 'problems' && (
            <ProblemsList
              snapshot={snapshot}
              catalog={catalog}
              validation={validation}
              onGoToNode={onGoToNode}
              onGoToEdge={onGoToEdge}
              onApplyFix={onApplyFix}
              onShowInBoard={onShowInBoard}
            />
          )}
          {tab === 'pending' && (
            <PendingList
              pending={pending}
              onConvertElement={onConvertElement}
              onShowInBoard={onShowInBoard}
              onApplyFix={onApplyFix}
              onGoToNode={onGoToNode}
            />
          )}
          {tab === 'steps' && (
            <StepListView rows={steps} onGoToNode={onGoToNode} onOpenConnections={onOpenConnections} />
          )}
        </div>
      )}
    </section>
  );
}
