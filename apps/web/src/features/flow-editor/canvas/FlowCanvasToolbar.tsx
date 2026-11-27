import { Maximize2, Plus, Redo2, Undo2 } from 'lucide-react';

import { Button } from '../../../components/ui/Button';
import { IconButton } from '../../../components/ui/IconButton';
import { Kbd } from '../../../components/ui/Kbd';
import { t } from '../../../i18n/t';

type FlowCanvasToolbarProps = {
  readOnly: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onAdd: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onFitView: () => void;
};

/** Barra del lienzo (arriba a la izquierda): agregar nodo, deshacer, rehacer y ver todo (docs/12 §10.2). */
export function FlowCanvasToolbar({
  readOnly,
  canUndo,
  canRedo,
  onAdd,
  onUndo,
  onRedo,
  onFitView,
}: FlowCanvasToolbarProps) {
  return (
    <div
      role="toolbar"
      aria-label={t('flowEditor.toolbar.label')}
      className="flex items-center gap-1 rounded-xl border border-border bg-surface p-1 shadow-raised"
    >
      <Button
        size="sm"
        variant="ghost"
        icon={<Plus aria-hidden="true" size={16} />}
        aria-keyshortcuts="Control+K"
        aria-disabled={readOnly || undefined}
        onClick={() => {
          if (!readOnly) onAdd();
        }}
      >
        {t('flowEditor.toolbar.addNode')}
        <span aria-hidden="true" className="ml-1">
          <Kbd keys={[t('flowEditor.key.ctrl'), 'K']} />
        </span>
      </Button>
      <span aria-hidden="true" className="mx-1 h-6 w-px bg-border" />
      <IconButton
        size="sm"
        label={t('flowEditor.toolbar.undo')}
        shortcut={t('flowEditor.key.undo')}
        icon={<Undo2 size={16} />}
        disabled={readOnly || !canUndo}
        onClick={onUndo}
      />
      <IconButton
        size="sm"
        label={t('flowEditor.toolbar.redo')}
        shortcut={t('flowEditor.key.redo')}
        icon={<Redo2 size={16} />}
        disabled={readOnly || !canRedo}
        onClick={onRedo}
      />
      <span aria-hidden="true" className="mx-1 h-6 w-px bg-border" />
      <Button size="sm" variant="ghost" icon={<Maximize2 aria-hidden="true" size={16} />} onClick={onFitView}>
        {t('flowEditor.toolbar.fitView')}
      </Button>
    </div>
  );
}
