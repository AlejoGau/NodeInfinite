import { NodeToolbar, Position } from '@xyflow/react';
import { Cable, PanelRightOpen, Presentation, Trash2 } from 'lucide-react';

import { IconButton } from '../../../components/ui/IconButton';
import { t } from '../../../i18n/t';

type NodeActionsToolbarProps = {
  visible: boolean;
  readOnly: boolean;
  bound: boolean;
  onOpen: () => void;
  onConnections: () => void;
  onShowInBoard: () => void;
  onDelete: () => void;
};

/** Barra del nodo seleccionado (docs/12-vista-tecnica.md §10.3): abrir, conexiones, ver en el tablero y eliminar. */
export function NodeActionsToolbar({
  visible,
  readOnly,
  bound,
  onOpen,
  onConnections,
  onShowInBoard,
  onDelete,
}: NodeActionsToolbarProps) {
  return (
    <NodeToolbar isVisible={visible} position={Position.Top} offset={10}>
      <div
        role="toolbar"
        aria-label={t('flowEditor.nodeToolbar.label')}
        className="nf-enter flex items-center gap-0.5 rounded-lg border border-border bg-surface p-1 shadow-raised"
      >
        <IconButton
          size="sm"
          label={t('flowEditor.nodeToolbar.open')}
          shortcut="Enter"
          icon={<PanelRightOpen size={16} />}
          onClick={onOpen}
        />
        <IconButton
          size="sm"
          label={t('flowEditor.nodeToolbar.connections')}
          icon={<Cable size={16} />}
          onClick={onConnections}
        />
        {bound && (
          <IconButton
            size="sm"
            label={t('flowEditor.nodeToolbar.showInBoard')}
            icon={<Presentation size={16} />}
            onClick={onShowInBoard}
          />
        )}
        {!readOnly && (
          <IconButton
            size="sm"
            label={t('flowEditor.nodeToolbar.delete')}
            shortcut={t('flowEditor.key.delete')}
            icon={<Trash2 size={16} />}
            onClick={onDelete}
          />
        )}
      </div>
    </NodeToolbar>
  );
}
