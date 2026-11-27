import { MessagesSquare, Moon, Sun } from 'lucide-react';
import type { ReactNode } from 'react';

import { useTheme } from '../../app/use-theme';
import { Brand } from '../../components/Brand';
import { Button } from '../../components/ui/Button';
import { IconButton } from '../../components/ui/IconButton';
import { t } from '../../i18n/t';
import { cx } from '../../shared/dom';
import { hueClasses, hueFor } from '../../shared/palette';
import { ASSISTANT_PANEL_ID } from '../assistant/AssistantPanel';

type TopBarProps = {
  businessName: string;
  /** Rubro del negocio, si se respondió en el cuestionario. */
  subtitle?: string | undefined;
  assistantOpen: boolean;
  onToggleAssistant: () => void;
  /** En la vista en grande: «Volver al tablero» y el selector de proceso (ADR-0017). */
  navigation?: ReactNode;
  /** El asistente es del tablero: en la vista en grande no se muestra su botón. */
  showAssistantToggle?: boolean;
  /** Espacio reservado para las acciones de la vista técnica, que se dibujan ahí con un portal. */
  actionsSlotRef?: ((element: HTMLElement | null) => void) | undefined;
};

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? `${words[0]?.[0] ?? ''}${words[1]?.[0] ?? ''}` : name.trim().slice(0, 2);
  return letters.toLocaleUpperCase('es');
}

export function TopBar({
  businessName,
  subtitle,
  assistantOpen,
  onToggleAssistant,
  navigation,
  showAssistantToggle = true,
  actionsSlotRef,
}: TopBarProps) {
  const { theme, toggle } = useTheme();
  const hue = hueFor(businessName);

  return (
    <header className="relative flex h-16 shrink-0 items-center gap-3 border-b border-border bg-surface px-4 text-foreground md:px-5">
      <Brand />
      <span aria-hidden="true" className="mx-1 h-7 w-px bg-border" />
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          aria-hidden="true"
          className={cx(
            'grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold',
            hueClasses[hue].tile,
          )}
        >
          {initials(businessName)}
        </span>
        <div className="min-w-0 leading-tight">
          <p className="truncate font-semibold">
            <span className="sr-only">{t('home.workspaceLabel')}: </span>
            {businessName}
          </p>
          {subtitle && <p className="truncate text-xs text-muted-foreground">{subtitle}</p>}
        </div>
      </div>
      {navigation && (
        <>
          <span aria-hidden="true" className="mx-1 h-7 w-px bg-border" />
          <div className="flex min-w-0 items-center gap-3">{navigation}</div>
        </>
      )}
      <span className="flex-1" />
      {actionsSlotRef && <div ref={actionsSlotRef} className="flex items-center" />}
      <IconButton
        label={theme === 'dark' ? t('home.theme.toLight') : t('home.theme.toDark')}
        icon={theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
        onClick={toggle}
      />
      {showAssistantToggle && (
        <Button
          size="sm"
          variant={assistantOpen ? 'secondary' : 'primary'}
          icon={<MessagesSquare aria-hidden="true" size={18} />}
          aria-expanded={assistantOpen}
          aria-controls={ASSISTANT_PANEL_ID}
          onClick={onToggleAssistant}
        >
          {t('home.assistant.toggle')}
        </Button>
      )}
      {/* Filo de color de la marca, apenas visible: da identidad sin competir con el contenido. */}
      <span aria-hidden="true" className="absolute inset-x-0 -bottom-px h-0.5 bg-brand-gradient opacity-80" />
    </header>
  );
}
