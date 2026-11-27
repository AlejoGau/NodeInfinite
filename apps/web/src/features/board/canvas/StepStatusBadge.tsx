import { WandSparkles, Workflow } from 'lucide-react';

import { t } from '../../../i18n/t';
import { cx } from '../../../shared/dom';
import type { StepBadgeInfo } from '../conversion';
import { CategoryTile } from '../../node-catalog';
import { STEP_STATUS_LABELS } from './flow-adapter';

function errorsLabel(count: number): string | undefined {
  if (count <= 0) return undefined;
  return count === 1 ? t('conversion.badge.errorsOne') : t('conversion.badge.errors', { count });
}

/**
 * Insignia del estado de un paso (docs/12-vista-tecnica.md §10.12): píldora de 22 px abajo a la izquierda del elemento,
 * con ícono y texto. El tablero es siempre claro: usa variables fijas (board-steps.css). El estado ya está en el nombre
 * accesible del elemento, así que la insignia es solo visual. Quien la dibuja la remonta al cambiar de estado (nf-pop).
 */
export function StepStatusBadge({ info }: { info: StepBadgeInfo }) {
  const requested = info.status === 'automationRequested';
  const tooltip = errorsLabel(info.errorCount);
  return (
    <span
      aria-hidden="true"
      data-status={info.status}
      data-tooltip={tooltip}
      data-tooltip-side="top"
      className={cx(
        'nf-step-badge nf-pop',
        requested ? 'nf-step-badge-requested' : 'nf-step-badge-progress',
        tooltip && 'nf-tooltip',
      )}
    >
      {requested ? (
        <WandSparkles size={13} strokeWidth={2.5} />
      ) : info.category ? (
        <CategoryTile category={info.category} size="xs" />
      ) : (
        <Workflow size={13} strokeWidth={2.5} />
      )}
      {t(STEP_STATUS_LABELS[info.status])}
    </span>
  );
}
