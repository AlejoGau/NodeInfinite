import { Workflow } from 'lucide-react';

import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { t } from '../../i18n/t';

/** Vista técnica sin marcos en el tablero (docs/12-vista-tecnica.md §10.8). */
export function NoProcessesState({ onGoToBoard }: { onGoToBoard: () => void }) {
  return (
    <div className="grid h-full place-items-center">
      <EmptyState
        icon={Workflow}
        title={t('workspace.empty.title')}
        body={t('workspace.empty.body')}
        actions={<Button onClick={onGoToBoard}>{t('workspace.goToBoard')}</Button>}
      />
    </div>
  );
}
