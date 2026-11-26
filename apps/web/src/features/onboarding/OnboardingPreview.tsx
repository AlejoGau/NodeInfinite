import type { StickyColor } from '@nodeinfinite/contracts';
import type { LucideIcon } from 'lucide-react';
import { Building2, CalendarClock, Store, Users, Wrench } from 'lucide-react';

import { industryLabels, priorityLabels, teamSizeLabels, toolLabels } from '../../i18n/es';
import { t } from '../../i18n/t';
import { cx } from '../../shared/dom';
import type { OnboardingAnswers } from './onboarding-steps';

type PreviewNote = {
  label: string;
  value: string | null;
  color: StickyColor;
  icon: LucideIcon;
  /** Posición dentro del tablero de muestra (400 × 500). */
  x: number;
  y: number;
  rotate: number;
};

const NOTE_WIDTH = 168;
const NOTE_HEIGHT = 100;

function notesFor(answers: OnboardingAnswers): PreviewNote[] {
  const industry =
    answers.industry === 'other' ? answers.industryOther.trim() || null : answers.industry ? industryLabels[answers.industry] : null;
  const priority =
    answers.priority === 'other' ? answers.priorityOther.trim() || null : answers.priority ? priorityLabels[answers.priority] : null;
  const tools = answers.tools.map((tool) => toolLabels[tool]);

  return [
    { label: t('onboarding.preview.name'), value: answers.businessName.trim() || null, color: 'yellow', icon: Building2, x: 16, y: 18, rotate: -3 },
    { label: t('onboarding.preview.industry'), value: industry, color: 'pink', icon: Store, x: 214, y: 92, rotate: 2.5 },
    { label: t('onboarding.preview.team'), value: answers.teamSize ? teamSizeLabels[answers.teamSize] : null, color: 'blue', icon: Users, x: 30, y: 196, rotate: 1.5 },
    { label: t('onboarding.preview.tools'), value: tools.length > 0 ? tools.join(', ') : null, color: 'green', icon: Wrench, x: 214, y: 280, rotate: -2 },
    { label: t('onboarding.preview.priority'), value: priority, color: 'violet', icon: CalendarClock, x: 46, y: 382, rotate: 2 },
  ];
}

function center(note: PreviewNote) {
  return { x: note.x + NOTE_WIDTH / 2, y: note.y + NOTE_HEIGHT / 2 };
}

/**
 * Tablero de muestra que se arma con las respuestas: cada pregunta agrega una nota y una flecha.
 * Es decorativo (repite lo que ya dice el formulario), así que se oculta a los lectores de pantalla.
 */
export function OnboardingPreview({ answers, stepIndex }: { answers: OnboardingAnswers; stepIndex: number }) {
  const notes = notesFor(answers);

  return (
    <div
      aria-hidden="true"
      className="bg-brand-wash relative hidden overflow-hidden border-l border-border lg:flex lg:flex-col lg:items-center lg:justify-center"
    >
      <div className="relative h-[500px] w-[400px]">
        <svg className="absolute inset-0 overflow-visible" viewBox="0 0 400 500" fill="none">
          {notes.slice(1).map((note, index) => {
            const previous = notes[index];
            if (!previous || index + 1 > stepIndex) return null;
            const from = center(previous);
            const to = center(note);
            const midY = (from.y + to.y) / 2;
            return (
              <path
                key={note.label}
                className="nf-draw"
                d={`M ${from.x} ${from.y} C ${from.x} ${midY}, ${to.x} ${midY}, ${to.x} ${to.y}`}
                stroke="var(--canvas-stroke)"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            );
          })}
        </svg>

        {notes.map((note, index) => {
          if (index > stepIndex) return null;
          const Icon = note.icon;
          const isCurrent = index === stepIndex;
          return (
            <div
              key={note.label}
              className="absolute"
              style={{ left: note.x, top: note.y, width: NOTE_WIDTH, height: NOTE_HEIGHT, rotate: `${note.rotate}deg` }}
            >
              <div
                className={cx(
                  'nf-pop flex h-full w-full flex-col gap-1 rounded-md p-3 text-canvas-ink shadow-sticky transition-[box-shadow,scale] duration-300 ease-out',
                  isCurrent && 'scale-105 shadow-overlay ring-2 ring-canvas-accent ring-offset-2 ring-offset-transparent',
                )}
                style={{ background: `var(--sticky-${note.color})` }}
              >
                <span className="flex items-center gap-1.5 text-xs font-semibold text-canvas-muted">
                  <Icon size={14} strokeWidth={2.5} />
                  {note.label}
                </span>
                <span className={cx('line-clamp-2 text-[15px] leading-snug font-bold', !note.value && 'text-canvas-muted/70 italic')}>
                  {note.value ?? '…'}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <p className="mt-6 max-w-xs text-center text-sm font-medium text-muted-foreground">{t('onboarding.preview.caption')}</p>
    </div>
  );
}
