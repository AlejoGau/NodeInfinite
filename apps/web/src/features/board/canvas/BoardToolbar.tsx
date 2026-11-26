import { Circle, Diamond, Frame, Redo2, Square, StickyNote, Type, Undo2, type LucideIcon } from 'lucide-react';

import { IconButton } from '../../../components/ui/IconButton';
import type { MessageKey } from '../../../i18n/es';
import { t } from '../../../i18n/t';
import { hueClasses, type Hue } from '../../../shared/palette';
import type { NewElementKind } from '../model/element-factory';

export const TOOL_SHORTCUTS: Record<string, NewElementKind> = {
  n: 'sticky',
  r: 'rectangle',
  d: 'diamond',
  o: 'ellipse',
  t: 'text',
  p: 'frame',
};

/** Cada herramienta con su color: se encuentran de un vistazo. */
const TOOLS: ReadonlyArray<{ kind: NewElementKind; label: MessageKey; shortcut: string; icon: LucideIcon; hue: Hue }> = [
  { kind: 'sticky', label: 'board.tool.sticky', shortcut: 'N', icon: StickyNote, hue: 'amber' },
  { kind: 'rectangle', label: 'board.tool.rectangle', shortcut: 'R', icon: Square, hue: 'sky' },
  { kind: 'diamond', label: 'board.tool.diamond', shortcut: 'D', icon: Diamond, hue: 'violet' },
  { kind: 'ellipse', label: 'board.tool.ellipse', shortcut: 'O', icon: Circle, hue: 'pink' },
  { kind: 'text', label: 'board.tool.text', shortcut: 'T', icon: Type, hue: 'slate' },
  { kind: 'frame', label: 'board.tool.frame', shortcut: 'P', icon: Frame, hue: 'teal' },
];

type BoardToolbarProps = {
  canUndo: boolean;
  canRedo: boolean;
  onAdd: (kind: NewElementKind) => void;
  onUndo: () => void;
  onRedo: () => void;
};

/** Herramientas del tablero. Agregar desde acá ubica el elemento en el centro de la vista (sin arrastrar). */
export function BoardToolbar({ canUndo, canRedo, onAdd, onUndo, onRedo }: BoardToolbarProps) {
  return (
    <div
      role="toolbar"
      aria-label={t('board.toolbar.label')}
      aria-orientation="vertical"
      className="nf-enter flex flex-col gap-1 rounded-2xl border border-border bg-surface p-1.5 text-foreground shadow-overlay"
    >
      {TOOLS.map(({ kind, label, shortcut, icon: Icon, hue }) => (
        <IconButton
          key={kind}
          label={t(label)}
          shortcut={shortcut}
          tooltipSide="right"
          icon={
            <span className={`grid size-8 place-items-center rounded-lg transition-transform duration-200 ${hueClasses[hue].tile}`}>
              <Icon size={18} strokeWidth={2.25} />
            </span>
          }
          onClick={() => onAdd(kind)}
          size="lg"
          className="[&:hover_span_span]:scale-110"
        />
      ))}
      <span aria-hidden="true" className="mx-2 my-1 h-px bg-border" />
      <IconButton
        label={t('board.tool.undo')}
        shortcut="Ctrl+Z"
        tooltipSide="right"
        icon={<Undo2 size={20} />}
        disabled={!canUndo}
        onClick={onUndo}
        size="lg"
      />
      <IconButton
        label={t('board.tool.redo')}
        shortcut="Ctrl+Y"
        tooltipSide="right"
        icon={<Redo2 size={20} />}
        disabled={!canRedo}
        onClick={onRedo}
        size="lg"
      />
    </div>
  );
}
