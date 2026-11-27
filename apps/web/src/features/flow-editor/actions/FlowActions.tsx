import { CircleCheck, CircleX, Play, Rocket, TriangleAlert } from 'lucide-react';

import { Button } from '../../../components/ui/Button';
import { useToast } from '../../../components/ui/toast';
import { t } from '../../../i18n/t';
import { describeIssues } from '../canvas/flow-canvas-adapter';

/** Se dibuja en la barra superior con un portal. */
export type FlowActionsProps = { errorCount: number; warningCount: number; onShowProblems: () => void };

/**
 * Resumen de problemas y las acciones Probar y Publicar (docs/12-vista-tecnica.md §10.10). Probar y Publicar todavía no
 * están disponibles: tienen aria-disabled (no disabled nativo) para que el teclado llegue y el aviso explique por qué.
 */
export function FlowActions({ errorCount, warningCount, onShowProblems }: FlowActionsProps) {
  const showToast = useToast();
  const clean = errorCount === 0 && warningCount === 0;
  const summary = clean
    ? t('flowEditor.actions.noProblems')
    : describeIssues({ errors: errorCount, warnings: warningCount });

  return (
    <div className="flex items-center gap-2">
      <Button
        size="sm"
        variant="ghost"
        aria-label={t('flowEditor.actions.problemsLabel', { summary })}
        onClick={onShowProblems}
      >
        {clean ? (
          <span className="inline-flex items-center gap-1 text-success">
            <CircleCheck aria-hidden="true" size={16} />
            <span className="text-foreground">{t('flowEditor.actions.noProblemsShort')}</span>
          </span>
        ) : (
          <>
            {errorCount > 0 && (
              <span className="inline-flex items-center gap-1 text-danger">
                <CircleX aria-hidden="true" size={16} />
                {errorCount}
              </span>
            )}
            {warningCount > 0 && (
              <span className="inline-flex items-center gap-1 text-warning">
                <TriangleAlert aria-hidden="true" size={16} />
                {warningCount}
              </span>
            )}
          </>
        )}
      </Button>
      <Button
        size="sm"
        variant="secondary"
        aria-disabled="true"
        className="cursor-not-allowed opacity-60 hover:translate-y-0"
        icon={<Play aria-hidden="true" size={16} />}
        onClick={() => showToast(t('flowEditor.actions.testUnavailable'))}
      >
        {t('flowEditor.actions.test')}
      </Button>
      <Button
        size="sm"
        aria-disabled="true"
        className="cursor-not-allowed opacity-60 hover:translate-y-0"
        icon={<Rocket aria-hidden="true" size={16} />}
        onClick={() => showToast(t('flowEditor.actions.publishUnavailable'))}
      >
        {t('flowEditor.actions.publish')}
        {errorCount > 0 && (
          <>
            <span
              aria-hidden="true"
              className="ml-1 rounded-full bg-primary-foreground/20 px-1.5 text-xs font-semibold"
            >
              {errorCount}
            </span>
            <span className="sr-only">{t('flowEditor.actions.publishBlocked', { count: errorCount })}</span>
          </>
        )}
      </Button>
    </div>
  );
}
