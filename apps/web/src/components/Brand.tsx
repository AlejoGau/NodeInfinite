import { InfinityIcon } from 'lucide-react';

import { t } from '../i18n/t';

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span
        className="grid size-9 place-items-center rounded-xl bg-brand-gradient text-white shadow-brand"
        aria-hidden="true"
      >
        <InfinityIcon size={22} strokeWidth={2.5} />
      </span>
      <span className={compact ? 'sr-only' : 'text-[17px] font-bold tracking-tight'}>{t('app.name')}</span>
    </div>
  );
}
