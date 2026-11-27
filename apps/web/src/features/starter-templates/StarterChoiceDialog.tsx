import { GitBranch, LayoutTemplate, MessagesSquare, PencilLine, type LucideIcon } from 'lucide-react';
import { useRef, type Ref } from 'react';

import { Dialog } from '../../components/ui/Dialog';
import { priorityLabels } from '../../i18n/es';
import { t } from '../../i18n/t';
import { cx } from '../../shared/dom';
import type { StarterTemplate } from './starter-templates';
import type { StarterChoice } from './template-outcome';

type StarterChoiceDialogProps = {
  open: boolean;
  template: StarterTemplate;
  onChoose: (choice: StarterChoice) => void;
};

/**
 * Los tres caminos del primer ingreso: el ejemplo de su prioridad (con sus pasos a la vista, para que se vea qué se
 * agrega y que es editable), el asistente o el tablero vacío. Cerrarlo sin elegir deja el tablero vacío.
 */
export function StarterChoiceDialog({ open, template, onChoose }: StarterChoiceDialogProps) {
  const exampleRef = useRef<HTMLButtonElement>(null);
  const { draft, priority } = template;

  return (
    <Dialog
      open={open}
      onClose={() => onChoose('dismissed')}
      size="md"
      title={t('starterTemplate.choice.title')}
      description={t('starterTemplate.choice.description', { priority: priorityLabels[priority] })}
      initialFocusRef={exampleRef}
    >
      <ul aria-label={t('starterTemplate.choice.optionsLabel')} className="space-y-3">
        <li>
          <ChoiceButton
            ref={exampleRef}
            icon={LayoutTemplate}
            title={t('starterTemplate.choice.example.title')}
            body={t('starterTemplate.choice.example.body', { name: draft.name })}
            emphasized
            onClick={() => onChoose('example')}
          />
          <ol
            aria-label={t('starterTemplate.preview.label')}
            className="mt-2 space-y-1.5 rounded-lg bg-surface-muted px-4 py-3 text-sm"
          >
            {draft.steps.map((step, index) => (
              <li key={`${index}-${step.text}`} className="flex items-start gap-2.5">
                <span
                  aria-hidden="true"
                  className="grid size-5 shrink-0 place-items-center rounded-full border border-border-strong bg-surface text-xs font-bold tabular-nums"
                >
                  {index + 1}
                </span>
                <span className="flex-1">{step.text}</span>
                {step.kind === 'decision' && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-hue-amber-soft px-2 py-0.5 text-xs font-semibold text-hue-amber-strong">
                    <GitBranch aria-hidden="true" size={12} />
                    {t('starterTemplate.preview.decision')}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </li>
        <li>
          <ChoiceButton
            icon={MessagesSquare}
            title={t('starterTemplate.choice.assistant.title')}
            body={t('starterTemplate.choice.assistant.body')}
            onClick={() => onChoose('assistant')}
          />
        </li>
        <li>
          <ChoiceButton
            icon={PencilLine}
            title={t('starterTemplate.choice.scratch.title')}
            body={t('starterTemplate.choice.scratch.body')}
            onClick={() => onChoose('scratch')}
          />
        </li>
      </ul>
    </Dialog>
  );
}

type ChoiceButtonProps = {
  ref?: Ref<HTMLButtonElement>;
  icon: LucideIcon;
  title: string;
  body: string;
  emphasized?: boolean;
  onClick: () => void;
};

/** Una opción como tarjeta grande: el título es el nombre accesible del botón y el texto, su descripción. */
function ChoiceButton({ ref, icon: Icon, title, body, emphasized = false, onClick }: ChoiceButtonProps) {
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      className={cx(
        'flex min-h-14 w-full cursor-pointer items-start gap-3 rounded-xl border bg-surface px-4 py-3 text-left text-foreground',
        'transition-[translate,box-shadow,background-color,border-color] duration-150 ease-out',
        'hover:-translate-y-px hover:bg-surface-muted hover:shadow-control active:translate-y-0',
        emphasized ? 'border-2 border-primary' : 'border-border-strong',
      )}
    >
      <span
        aria-hidden="true"
        className={cx(
          'grid size-9 shrink-0 place-items-center rounded-lg',
          emphasized ? 'bg-primary text-primary-foreground' : 'bg-surface-muted text-foreground',
        )}
      >
        <Icon size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        <span className="mt-0.5 block text-sm text-muted-foreground">{body}</span>
      </span>
    </button>
  );
}
