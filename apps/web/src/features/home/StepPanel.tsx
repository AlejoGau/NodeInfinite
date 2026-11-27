import type { NodeId } from '@nodeinfinite/contracts';
import { Maximize2, PanelRightClose, StickyNote, WandSparkles, Wrench } from 'lucide-react';
import { useCallback, useId, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react';

import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { IconButton } from '../../components/ui/IconButton';
import { t } from '../../i18n/t';
import { cx } from '../../shared/dom';
import type { PresenceState } from '../../shared/use-presence';
import { StepStatusBadge } from '../board/canvas/StepStatusBadge';
import type { BoardStepsApi } from '../board/conversion';
import type { BoardSnapshot } from '../board/model/board-store';
import type { StepLogicScope } from '../flow-editor/step-panel/StepLogic';
import { elementLabel } from '../flow-document';
import type { StepPanelTarget } from './step-panel-target';

export const STEP_PANEL_ID = 'step-panel';

export type StepPanelProps = {
  presence: PresenceState;
  target: StepPanelTarget;
  board: BoardSnapshot;
  steps: BoardStepsApi;
  /** Por debajo de 768 px la vista en grande no está disponible. */
  openLargeAvailable: boolean;
  /** Esc o el botón de cerrar; quien lo abre devuelve el foco al elemento del tablero. */
  onClose: () => void;
  onOpenLarge: (nodeId: NodeId | null) => void;
  onConvert: (elementId: string) => void;
  /** El flujo chico, el inspector y los problemas (StepLogic, que se descarga aparte). */
  renderLogic: (scope: StepLogicScope) => ReactNode;
};

/**
 * El panel del paso (ADR-0017): a la derecha del tablero, con la lógica del paso o del proceso seleccionado. Habla de
 * «pasos» en sus títulos; dentro del flujo chico, los nodos se ven con su nombre técnico.
 */
export function StepPanel({
  presence,
  target,
  board,
  steps,
  openLargeAvailable,
  onClose,
  onOpenLarge,
  onConvert,
  renderLogic,
}: StepPanelProps) {
  const titleId = useId();
  const getStatus = useCallback(
    () => (target.kind === 'step' ? steps.getStatus(target.id) : null),
    [steps, target],
  );
  const info = useSyncExternalStore(steps.subscribe, getStatus, getStatus);
  const getCoverage = useCallback(
    () => (target.kind === 'process' ? steps.getCoverage(target.id) : null),
    [steps, target],
  );
  const coverage = useSyncExternalStore(steps.subscribe, getCoverage, getCoverage);

  const element = board.elementsById.get(target.id);
  const frame = board.elementsById.get(target.processId);
  const title = element ? elementLabel(element) : '';
  const processName = frame ? elementLabel(frame) : t('ui.flow.unnamedProcess');
  const linkedNodeIds = info !== null && info.nodeIds.length > 0 ? info.nodeIds : null;
  const hasLogic = target.kind === 'process' || linkedNodeIds !== null;

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    // El lienzo chico, el inspector y los diálogos manejan antes su propio Esc.
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    onClose();
  };

  const openLarge = () => {
    if (openLargeAvailable) onOpenLarge(linkedNodeIds?.[0] ?? null);
  };

  let body: ReactNode;
  if (target.kind === 'process') {
    body = renderLogic({ kind: 'process' });
  } else if (linkedNodeIds !== null) {
    body = renderLogic({ kind: 'step', elementId: target.id, nodeIds: linkedNodeIds });
  } else {
    const requested = info?.status === 'automationRequested';
    body = (
      <EmptyState
        icon={requested ? WandSparkles : StickyNote}
        title={t('workspace.stepPanel.unbound.title')}
        body={requested ? t('workspace.stepPanel.unbound.requestedBody') : t('workspace.stepPanel.unbound.body')}
        actions={
          <Button icon={<WandSparkles aria-hidden="true" size={18} />} onClick={() => onConvert(target.id)}>
            {t('conversion.action.convert')}
          </Button>
        }
      />
    );
  }

  return (
    <aside
      id={STEP_PANEL_ID}
      aria-label={
        target.kind === 'step' ? t('workspace.stepPanel.stepLabel') : t('workspace.stepPanel.processLabel')
      }
      onKeyDown={onKeyDown}
      className={cx(
        'flex w-full max-w-100 shrink-0 flex-col border-l border-border bg-surface text-foreground',
        'max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-(--z-index-panel) max-lg:shadow-overlay',
        presence === 'leaving' ? 'nf-panel-out' : 'nf-panel-in',
      )}
    >
      <header className="flex items-start gap-3 border-b border-border px-4 py-3.5">
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold text-muted-foreground">
            {target.kind === 'step'
              ? `${t('workspace.stepPanel.kindStep')} · ${processName}`
              : t('workspace.stepPanel.kindProcess')}
          </p>
          <h2 id={titleId} className="text-base leading-tight font-bold break-words">
            {target.kind === 'step' ? title : processName}
          </h2>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {target.kind === 'step' && (
              <StepStatusBadge
                inline
                info={info ?? { status: 'documentation', errorCount: 0 }}
              />
            )}
            {coverage !== null && (
              <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                <Wrench aria-hidden="true" size={14} />
                {t('conversion.coverage', { inProgress: coverage.inProgress, steps: coverage.steps })}
              </span>
            )}
          </div>
        </div>
        <IconButton
          label={t('workspace.stepPanel.close')}
          icon={<PanelRightClose size={20} />}
          onClick={onClose}
        />
      </header>
      {hasLogic && (
        <div className="border-b border-border px-4 py-2.5">
          <Button
            size="sm"
            variant="secondary"
            icon={<Maximize2 aria-hidden="true" size={16} />}
            aria-disabled={openLargeAvailable ? undefined : true}
            data-tooltip={openLargeAvailable ? undefined : t('workspace.stepPanel.openLargeUnavailable')}
            className={cx(!openLargeAvailable && 'nf-tooltip cursor-not-allowed opacity-60')}
            onClick={openLarge}
          >
            {t('workspace.stepPanel.openLarge')}
          </Button>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">{body}</div>
    </aside>
  );
}
