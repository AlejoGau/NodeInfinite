import { STICKY_COLORS, type BoardElement } from '@nodeinfinite/contracts';
import { NodeToolbar, Position } from '@xyflow/react';
import { Pencil, Spline, Trash2 } from 'lucide-react';

import { IconButton } from '../../../components/ui/IconButton';
import { stickyColorLabels } from '../../../i18n/es';
import { t } from '../../../i18n/t';
import { cx } from '../../../shared/dom';
import { useBoardUi } from './board-ui-context';

/** Acciones del elemento seleccionado. También son la alternativa a arrastrar (WCAG 2.5.7). */
export function ElementToolbar({ element, visible }: { element: BoardElement; visible: boolean }) {
  const ui = useBoardUi();
  const { id } = element;

  return (
    <NodeToolbar isVisible={visible} position={Position.Top} offset={12}>
      <div
        role="toolbar"
        aria-label={t('board.element.toolbarLabel')}
        className="nf-pop flex items-center gap-1 rounded-xl border border-border bg-surface p-1.5 text-foreground shadow-overlay"
      >
        {element.kind === 'sticky' && (
          <>
            {STICKY_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={t('board.element.colorLabel', { color: stickyColorLabels[color] })}
                aria-pressed={element.color === color}
                title={stickyColorLabels[color]}
                onClick={() => ui.setColor(id, color)}
                className={cx(
                  'size-7 rounded-full border border-control-border transition-transform duration-150 hover:scale-110',
                  element.color === color && 'ring-2 ring-ring ring-offset-2 ring-offset-surface',
                )}
                style={{ background: `var(--sticky-${color})` }}
              />
            ))}
            <span aria-hidden="true" className="mx-1 h-6 w-px bg-border" />
          </>
        )}
        <IconButton
          size="sm"
          label={t('board.element.edit')}
          shortcut="Enter"
          icon={<Pencil size={16} />}
          onClick={() => ui.startEditing(id)}
        />
        {element.kind !== 'frame' && (
          <IconButton
            size="sm"
            label={t('board.element.connect')}
            icon={<Spline size={16} />}
            pressed={ui.connectFromId === id}
            onClick={() => ui.startConnecting(id)}
          />
        )}
        <IconButton
          size="sm"
          label={t('board.element.delete')}
          shortcut="Supr"
          icon={<Trash2 size={16} />}
          onClick={() => ui.remove(id)}
          className="hover:text-danger"
        />
      </div>
    </NodeToolbar>
  );
}
