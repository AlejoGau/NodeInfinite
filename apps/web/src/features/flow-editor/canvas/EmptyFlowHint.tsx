import { Presentation, Zap } from 'lucide-react';

import { Button } from '../../../components/ui/Button';
import { Kbd } from '../../../components/ui/Kbd';
import { t } from '../../../i18n/t';
import { CategoryTile } from '../../node-catalog';

type EmptyFlowHintProps = {
  readOnly: boolean;
  hasConvertibleSteps: boolean;
  onAddTrigger: () => void;
  onConvertFromBoard: () => void;
};

const SAMPLE_CATEGORIES = ['trigger', 'action', 'logic'] as const;

/** Flujo vacío (docs/12-vista-tecnica.md §10.8): tres baldosas unidas por una línea y las dos formas de empezar. */
export function EmptyFlowHint({
  readOnly,
  hasConvertibleSteps,
  onAddTrigger,
  onConvertFromBoard,
}: EmptyFlowHintProps) {
  return (
    <div className="pointer-events-none absolute inset-0 z-(--z-index-canvas-ui) grid place-items-center p-6">
      <div className="nf-pop pointer-events-auto w-full max-w-md overflow-hidden rounded-2xl border border-border bg-surface text-center text-foreground shadow-overlay">
        <div
          aria-hidden="true"
          className="relative flex h-28 items-center justify-center border-b border-border bg-flow-canvas"
        >
          <svg
            className="absolute inset-0 m-auto h-10 w-[200px] overflow-visible"
            viewBox="0 0 200 40"
            fill="none"
          >
            <path
              className="nf-draw"
              d="M 30 20 L 170 20"
              stroke="var(--flow-edge)"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
          <div className="relative flex w-[200px] items-center justify-between">
            {SAMPLE_CATEGORIES.map((category, index) => (
              <span key={category} className="nf-stagger" style={{ ['--i' as string]: index + 1 }}>
                <CategoryTile category={category} size="lg" />
              </span>
            ))}
          </div>
        </div>
        <div className="p-6">
          <h2 className="text-xl font-bold tracking-tight">{t('flowEditor.empty.title')}</h2>
          <p className="mt-2 text-muted-foreground">{t('flowEditor.empty.body')}</p>
          {!readOnly && (
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Button icon={<Zap aria-hidden="true" size={18} />} onClick={onAddTrigger}>
                {t('flowEditor.empty.addTrigger')}
              </Button>
              {hasConvertibleSteps && (
                <Button
                  variant="secondary"
                  icon={<Presentation aria-hidden="true" size={18} />}
                  onClick={onConvertFromBoard}
                >
                  {t('flowEditor.empty.convert')}
                </Button>
              )}
            </div>
          )}
          {!readOnly && (
            <p className="mt-4 flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Kbd keys={[t('flowEditor.key.ctrl'), 'K']} />
              {t('flowEditor.empty.searchHint')}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
