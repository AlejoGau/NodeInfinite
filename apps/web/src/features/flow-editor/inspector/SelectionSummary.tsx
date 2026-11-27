import { Trash2 } from 'lucide-react';

import { Button } from '../../../components/ui/Button';
import { t } from '../../../i18n/t';

export type SelectionSummaryProps = { count: number; readOnly: boolean; onDelete: () => void; onClear: () => void };

/** Varios nodos seleccionados: «3 nodos seleccionados» con «Eliminar» (el aviso con «Deshacer» lo da quien borra). */
export function SelectionSummary({ count, readOnly, onDelete, onClear }: SelectionSummaryProps) {
  return (
    <aside aria-label={t('inspector.selection.label')} className="flex flex-col gap-4 p-4">
      <p className="text-base font-semibold text-foreground">
        {count === 1
          ? t('inspector.selection.countOne', { count })
          : t('inspector.selection.countOther', { count })}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="danger"
          size="sm"
          icon={<Trash2 aria-hidden="true" size={16} />}
          aria-disabled={readOnly || undefined}
          onClick={() => {
            if (!readOnly) onDelete();
          }}
        >
          {t('inspector.selection.delete')}
        </Button>
        <Button variant="secondary" size="sm" onClick={onClear}>
          {t('inspector.selection.clear')}
        </Button>
      </div>
    </aside>
  );
}
