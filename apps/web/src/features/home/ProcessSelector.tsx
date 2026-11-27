import type { ProcessId } from '@nodeinfinite/contracts';
import { ChevronDown } from 'lucide-react';
import { useId } from 'react';

import { controlClasses } from '../../components/ui/Field';
import { t } from '../../i18n/t';
import { cx } from '../../shared/dom';
import { hueClasses, hueFor, PROCESS_HUES } from '../../shared/palette';

export type ProcessSelectorOption = {
  readonly id: ProcessId;
  readonly name: string;
  readonly nodeCount: number | null;
};

export type ProcessSelectorProps = {
  processes: readonly ProcessSelectorOption[];
  value: ProcessId | null;
  onChange: (processId: ProcessId) => void;
};

function optionLabel(option: ProcessSelectorOption): string {
  if (option.nodeCount === null) return option.name;
  return option.nodeCount === 1
    ? t('workspace.process.optionOne', { name: option.name })
    : t('workspace.process.option', { name: option.name, count: option.nodeCount });
}

/** Selector de proceso de la vista técnica (docs/12 §10.1): `<select>` nativo con el color del proceso al costado. */
export function ProcessSelector({ processes, value, onChange }: ProcessSelectorProps) {
  const id = useId();
  const selected = processes.find((process) => process.id === value);
  return (
    <div className="flex min-w-0 items-center gap-2">
      <label htmlFor={id} className="text-sm font-medium text-muted-foreground">
        {t('workspace.process.label')}
      </label>
      <span
        aria-hidden="true"
        className={cx(
          'size-2.5 shrink-0 rounded-full',
          selected ? hueClasses[hueFor(selected.id, PROCESS_HUES)].solid : 'bg-border',
        )}
      />
      <div className="relative min-w-0">
        <select
          id={id}
          value={value ?? ''}
          onChange={(event) => {
            const next = processes.find((process) => process.id === event.target.value);
            if (next) onChange(next.id);
          }}
          className={cx(controlClasses, 'h-9 max-w-[280px] appearance-none truncate pr-8 pl-3 text-sm')}
        >
          {value === null && <option value="" disabled />}
          {processes.map((process) => (
            <option key={process.id} value={process.id}>
              {optionLabel(process)}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden="true"
          size={16}
          className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground"
        />
      </div>
    </div>
  );
}
