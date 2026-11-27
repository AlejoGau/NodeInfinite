import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';

import { cx } from '../../shared/dom';
import { nextEnabledIndex } from './Tabs';

export type SegmentedOption<T extends string> = {
  value: T;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  /** Por qué no se puede elegir: se lee junto a la opción y aparece al pasar el mouse. */
  disabledReason?: string;
};

export type SegmentedControlProps<T extends string> = {
  label: string;
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  size: 'sm' | 'md';
};

const ARROW_STEPS: Readonly<Record<string, 1 | -1>> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

/**
 * Grupo de opciones excluyentes (`role="radiogroup"`). Las flechas mueven y eligen; el indicador se desliza con
 * `translate`. Una opción deshabilitada usa `aria-disabled`: el teclado llega y se lee el motivo.
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  size,
}: SegmentedControlProps<T>) {
  const baseId = useId();
  const buttons = useRef(new Map<T, HTMLButtonElement>());
  const selectedIndex = options.findIndex((option) => option.value === value);
  const focusIndex =
    selectedIndex >= 0
      ? selectedIndex
      : Math.max(
          0,
          options.findIndex((option) => !option.disabled),
        );

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = Object.hasOwn(ARROW_STEPS, event.key) ? ARROW_STEPS[event.key] : undefined;
    if (step === undefined) return;
    event.preventDefault();
    const next = options[nextEnabledIndex(options, focusIndex, step)];
    if (!next || next.disabled) return;
    onChange(next.value);
    buttons.current.get(next.value)?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      className="inline-flex rounded-lg border border-border bg-surface-muted p-0.5"
    >
      <div className="relative flex">
        {selectedIndex >= 0 && (
          <span
            aria-hidden="true"
            className="absolute inset-y-0 left-0 rounded-md bg-surface shadow-control transition-[translate] duration-200 ease-out"
            style={{ width: `${100 / options.length}%`, translate: `${selectedIndex * 100}% 0` }}
          />
        )}
        {options.map((option, index) => {
          const checked = option.value === value;
          const reasonId = option.disabled && option.disabledReason ? `${baseId}-reason-${index}` : undefined;
          return (
            <button
              key={option.value}
              ref={(element) => {
                if (element) buttons.current.set(option.value, element);
                else buttons.current.delete(option.value);
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-disabled={option.disabled || undefined}
              aria-describedby={reasonId}
              title={option.disabled ? option.disabledReason : undefined}
              tabIndex={index === focusIndex ? 0 : -1}
              onClick={() => {
                if (!option.disabled) onChange(option.value);
              }}
              className={cx(
                'relative inline-flex flex-1 basis-0 items-center justify-center gap-1.5 rounded-md font-semibold whitespace-nowrap transition-colors duration-150',
                size === 'sm' ? 'h-8 px-3 text-xs' : 'h-9 px-4 text-sm',
                checked ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
                option.disabled && 'opacity-50 hover:text-muted-foreground',
              )}
            >
              {option.icon && (
                <span aria-hidden="true" className="inline-flex">
                  {option.icon}
                </span>
              )}
              {option.label}
            </button>
          );
        })}
      </div>
      {options.map((option, index) =>
        option.disabled && option.disabledReason ? (
          <span key={option.value} id={`${baseId}-reason-${index}`} className="sr-only">
            {option.disabledReason}
          </span>
        ) : null,
      )}
    </div>
  );
}
