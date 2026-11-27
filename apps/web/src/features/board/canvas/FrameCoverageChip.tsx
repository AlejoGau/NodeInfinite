import { Wrench } from 'lucide-react';

import { t } from '../../../i18n/t';
import type { StepCoverage } from '../conversion';

/** «2 de 5 pasos en construcción», en el encabezado del marco. Solo aparece con al menos un paso en construcción. */
export function FrameCoverageChip({ coverage }: { coverage: StepCoverage }) {
  if (coverage.inProgress === 0) return null;
  return (
    <span className="nf-frame-coverage nf-pop">
      <Wrench aria-hidden="true" size={12} strokeWidth={2.5} />
      {t('conversion.coverage', { inProgress: coverage.inProgress, steps: coverage.steps })}
    </span>
  );
}
