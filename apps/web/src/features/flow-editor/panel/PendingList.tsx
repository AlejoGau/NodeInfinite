import type { DiagnosticFix, NodeId } from '@nodeinfinite/contracts';
import { Construction, Unlink, WandSparkles } from 'lucide-react';
import { useId, type ReactNode } from 'react';

import { Button } from '../../../components/ui/Button';
import { t } from '../../../i18n/t';
import type { OrphanReason, PendingItem } from '../model/pending-items';

export type PendingListProps = {
  pending: readonly PendingItem[];
  onConvertElement: (elementId: string) => void;
  onShowInBoard: (elementId: string) => void;
  onApplyFix: (fix: DiagnosticFix) => void;
  onGoToNode: (nodeId: NodeId) => void;
};

const ORPHAN_TEXT: Readonly<Record<OrphanReason, () => string>> = {
  elementMissing: () => t('flowPanel.pending.orphan.elementMissing'),
  elementOutsideProcess: () => t('flowPanel.pending.orphan.elementOutsideProcess'),
  elementIsFrame: () => t('flowPanel.pending.orphan.elementIsFrame'),
  nodesMissing: () => t('flowPanel.pending.orphan.nodesMissing'),
};

/** «26/11»: el día del pedido, sin hora. */
function formatRequestDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });
}

/** Pendientes del proceso (docs/12-vista-tecnica.md §10.7): pedidos, vínculos huérfanos y pasos en construcción. */
export function PendingList({
  pending,
  onConvertElement,
  onShowInBoard,
  onApplyFix,
  onGoToNode,
}: PendingListProps) {
  if (pending.length === 0)
    return <p className="p-4 text-sm text-muted-foreground">{t('flowPanel.pending.none')}</p>;

  return (
    <ul className="flex flex-col gap-1 p-3">
      {pending.map((item) => {
        switch (item.kind) {
          case 'automationRequest':
            return (
              <PendingRow
                key={`request:${item.elementId}`}
                icon={<WandSparkles aria-hidden="true" size={16} className="text-accent" />}
                text={t('flowPanel.pending.request', {
                  label: item.label,
                  date: formatRequestDate(item.requestedAt),
                })}
                {...(item.note !== undefined
                  ? { note: t('flowPanel.pending.note', { note: item.note }) }
                  : {})}
                actions={(describedBy) => (
                  <Button
                    size="sm"
                    variant="secondary"
                    aria-describedby={describedBy}
                    onClick={() => onConvertElement(item.elementId)}
                  >
                    {t('flowPanel.pending.convert')}
                  </Button>
                )}
              />
            );
          case 'orphanBinding':
            return (
              <PendingRow
                key={`orphan:${item.elementId}`}
                icon={<Unlink aria-hidden="true" size={16} className="text-warning" />}
                text={ORPHAN_TEXT[item.reason]()}
                actions={(describedBy) =>
                  item.reason === 'nodesMissing' ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-describedby={describedBy}
                      onClick={() => onApplyFix({ kind: 'pruneBinding', elementId: item.elementId })}
                    >
                      {t('flowPanel.fix.pruneBinding')}
                    </Button>
                  ) : (
                    <>
                      <Button
                        size="sm"
                        variant="secondary"
                        aria-describedby={describedBy}
                        onClick={() => onApplyFix({ kind: 'unbindElement', elementId: item.elementId })}
                      >
                        {t('flowPanel.fix.unbindElement')}
                      </Button>
                      {item.reason !== 'elementMissing' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-describedby={describedBy}
                          onClick={() => onShowInBoard(item.elementId)}
                        >
                          {t('flowPanel.problems.showInBoard')}
                        </Button>
                      )}
                    </>
                  )
                }
              />
            );
          case 'stepInProgress':
            return (
              <PendingRow
                key={`step:${item.elementId}`}
                icon={<Construction aria-hidden="true" size={16} className="text-muted-foreground" />}
                text={t('flowPanel.pending.step', {
                  label: item.label,
                  nodes:
                    item.nodeIds.length === 1
                      ? t('flowPanel.pending.oneNode')
                      : t('flowPanel.pending.nodes', { count: item.nodeIds.length }),
                  problems:
                    item.errorCount === 0
                      ? t('flowPanel.pending.noProblems')
                      : item.errorCount === 1
                        ? t('flowPanel.pending.oneProblem')
                        : t('flowPanel.pending.problems', { count: item.errorCount }),
                })}
                actions={(describedBy) => {
                  const [first] = item.nodeIds;
                  return (
                    <>
                      {first !== undefined && (
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-describedby={describedBy}
                          onClick={() => onGoToNode(first)}
                        >
                          {t('flowPanel.problems.view')}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-describedby={describedBy}
                        onClick={() => onShowInBoard(item.elementId)}
                      >
                        {t('flowPanel.problems.showInBoard')}
                      </Button>
                    </>
                  );
                }}
              />
            );
        }
      })}
    </ul>
  );
}

function PendingRow({
  icon,
  text,
  note,
  actions,
}: {
  icon: ReactNode;
  text: string;
  note?: string;
  actions: (describedBy: string) => ReactNode;
}) {
  const textId = useId();
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-1 py-1 hover:bg-surface-muted">
      <span className="shrink-0">{icon}</span>
      <span id={textId} className="min-w-0 flex-1 text-sm">
        {text}
        {note !== undefined && <span className="ml-1 text-muted-foreground">{note}</span>}
      </span>
      <span className="flex shrink-0 gap-1">{actions(textId)}</span>
    </li>
  );
}
