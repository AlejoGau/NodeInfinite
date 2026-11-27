import type { NodeId } from '@nodeinfinite/contracts';
import { CircleX, TriangleAlert } from 'lucide-react';

import { Button } from '../../../components/ui/Button';
import { t } from '../../../i18n/t';
import { describeIssues } from '../canvas/flow-canvas-adapter';
import type { StepLink, StepRow } from '../model/steps-outline';

export type StepListViewProps = {
  rows: readonly StepRow[];
  onGoToNode: (nodeId: NodeId) => void;
  onOpenConnections: (nodeId: NodeId) => void;
};

function linkText(link: StepLink, direction: 'in' | 'out'): string {
  if (link.portLabel === undefined) return link.nodeLabel;
  return direction === 'out'
    ? t('flowPanel.steps.outgoingPort', { node: link.nodeLabel, port: link.portLabel })
    : t('flowPanel.steps.incomingPort', { node: link.nodeLabel, port: link.portLabel });
}

function LinkCell({ links, direction }: { links: readonly StepLink[]; direction: 'in' | 'out' }) {
  if (links.length === 0) return <span className="text-muted-foreground">{t('flowPanel.steps.none')}</span>;
  return (
    <ul>
      {links.map((link) => (
        <li key={link.edgeId}>{linkText(link, direction)}</li>
      ))}
    </ul>
  );
}

/**
 * La vista de lista del flujo (docs/12-vista-tecnica.md §10.7): una tabla en orden topológico, navegable con lector de
 * pantalla. Es otra alternativa sin arrastre para recorrer y conectar.
 */
export function StepListView({ rows, onGoToNode, onOpenConnections }: StepListViewProps) {
  if (rows.length === 0)
    return <p className="p-4 text-sm text-muted-foreground">{t('flowPanel.steps.empty')}</p>;

  return (
    <div className="p-3">
      <table className="w-full border-collapse text-left text-sm">
        <caption className="sr-only">{t('flowPanel.steps.caption')}</caption>
        <thead className="text-xs text-muted-foreground">
          <tr className="border-b border-border">
            <th scope="col" className="px-2 py-1.5 font-semibold">
              {t('flowPanel.steps.column.node')}
            </th>
            <th scope="col" className="px-2 py-1.5 font-semibold">
              {t('flowPanel.steps.column.incoming')}
            </th>
            <th scope="col" className="px-2 py-1.5 font-semibold">
              {t('flowPanel.steps.column.outgoing')}
            </th>
            <th scope="col" className="px-2 py-1.5 font-semibold">
              {t('flowPanel.steps.column.problems')}
            </th>
            <th scope="col" className="px-2 py-1.5 font-semibold">
              {t('flowPanel.steps.column.actions')}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const issues = describeIssues({ errors: row.errorCount, warnings: row.warningCount });
            return (
              <tr key={row.nodeId} className="border-b border-border align-top last:border-b-0">
                <th scope="row" className="px-2 py-1.5 font-medium">
                  {row.label}
                  <span className="block text-xs font-normal text-muted-foreground">{row.typeName}</span>
                </th>
                <td className="px-2 py-1.5">
                  <LinkCell links={row.incoming} direction="in" />
                </td>
                <td className="px-2 py-1.5">
                  <LinkCell links={row.outgoing} direction="out" />
                </td>
                <td className="px-2 py-1.5">
                  {issues === '' ? (
                    <span className="text-muted-foreground">{t('flowPanel.steps.noProblems')}</span>
                  ) : (
                    <span className="inline-flex items-center gap-1">
                      {row.errorCount > 0 ? (
                        <CircleX aria-hidden="true" size={14} className="text-danger" />
                      ) : (
                        <TriangleAlert aria-hidden="true" size={14} className="text-warning" />
                      )}
                      {issues}
                    </span>
                  )}
                </td>
                <td className="px-2 py-1.5">
                  <span className="flex gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={t('flowPanel.steps.openLabel', { node: row.label })}
                      onClick={() => onGoToNode(row.nodeId)}
                    >
                      {t('flowPanel.steps.open')}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={t('flowPanel.steps.connectionsLabel', { node: row.label })}
                      onClick={() => onOpenConnections(row.nodeId)}
                    >
                      {t('flowPanel.steps.connections')}
                    </Button>
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
