import {
  CURRENT_TOOLS,
  INDUSTRIES,
  MAX_BUSINESS_NAME_LENGTH,
  MAX_OTHER_TEXT_LENGTH,
  PRIORITIES,
  TEAM_SIZES,
  type BusinessProfile,
} from '@nodeinfinite/contracts';
import { ArrowLeft, ArrowRight, CircleAlert, Rocket } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent, type RefObject } from 'react';

import { Brand } from '../../components/Brand';
import { Button } from '../../components/ui/Button';
import { industryLabels, priorityLabels, teamSizeLabels, toolLabels, type MessageKey } from '../../i18n/es';
import { t } from '../../i18n/t';
import { ChoiceCards } from './ChoiceCards';
import {
  EMPTY_ANSWERS,
  STEP_IDS,
  clearStep,
  isOptionalStep,
  toBusinessProfile,
  validateStep,
  type OnboardingAnswers,
  type StepId,
} from './onboarding-steps';
import { OnboardingPreview } from './OnboardingPreview';
import { industryVisuals, priorityVisuals, teamSizeVisuals, toolVisuals } from './option-visuals';

const STEP_TEXT: Record<StepId, { title: MessageKey; help: MessageKey }> = {
  name: { title: 'onboarding.name.title', help: 'onboarding.name.help' },
  industry: { title: 'onboarding.industry.title', help: 'onboarding.industry.help' },
  teamSize: { title: 'onboarding.teamSize.title', help: 'onboarding.teamSize.help' },
  tools: { title: 'onboarding.tools.title', help: 'onboarding.tools.help' },
  priority: { title: 'onboarding.priority.title', help: 'onboarding.priority.help' },
};

type Direction = 'forward' | 'back';

type OnboardingFlowProps = {
  onComplete: (profile: BusinessProfile) => void;
};

/** Cuestionario inicial de pantalla completa: 5 preguntas sobre el negocio. */
export function OnboardingFlow({ onComplete }: OnboardingFlowProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [direction, setDirection] = useState<Direction>('forward');
  const [answers, setAnswers] = useState<OnboardingAnswers>(EMPTY_ANSWERS);
  const [showNameError, setShowNameError] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const ids = useId();

  const step: StepId = STEP_IDS[stepIndex] ?? 'name';
  const total = STEP_IDS.length;
  const isLast = stepIndex === total - 1;
  const titleId = `${ids}-title`;
  const progress = (stepIndex + 1) / total;

  // Al cambiar de pregunta, el foco va al título para que se anuncie la pregunta nueva.
  useEffect(() => {
    if (step === 'name') nameInputRef.current?.focus();
    else headingRef.current?.focus();
  }, [step]);

  const update = (patch: Partial<OnboardingAnswers>) => setAnswers((current) => ({ ...current, ...patch }));

  const goNext = (current: OnboardingAnswers) => {
    if (validateStep(step, current) === 'name-required') {
      setShowNameError(true);
      nameInputRef.current?.focus();
      return;
    }
    if (isLast) {
      onComplete(toBusinessProfile(current, new Date()));
      return;
    }
    setDirection('forward');
    setStepIndex((index) => index + 1);
  };

  const goBack = () => {
    setDirection('back');
    setStepIndex((index) => index - 1);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    goNext(answers);
  };

  const handleSkip = () => {
    const cleared = clearStep(step, answers);
    setAnswers(cleared);
    goNext(cleared);
  };

  return (
    <div className="grid min-h-dvh bg-background lg:grid-cols-[minmax(0,1fr)_minmax(440px,0.85fr)]">
      <div className="flex min-h-dvh flex-col">
        <header className="flex items-center justify-between gap-4 px-6 pt-6 md:px-12">
          <Brand />
          <span className="rounded-full bg-surface-muted px-3 py-1 text-sm font-semibold text-muted-foreground tabular-nums">
            {t('onboarding.progress', { current: stepIndex + 1, total })}
          </span>
        </header>

        <div className="px-6 pt-5 md:px-12">
          <div
            role="progressbar"
            aria-label={t('onboarding.progressLabel')}
            aria-valuemin={1}
            aria-valuemax={total}
            aria-valuenow={stepIndex + 1}
            aria-valuetext={t('onboarding.progress', { current: stepIndex + 1, total })}
            className="h-1.5 w-full overflow-hidden rounded-full bg-border"
          >
            <div
              className="h-full origin-left rounded-full bg-brand-gradient transition-transform duration-500 ease-out"
              style={{ transform: `scaleX(${progress})` }}
            />
          </div>
        </div>

        <main className="flex flex-1 justify-center px-6 pt-10 pb-10 md:items-center md:px-12 md:pt-4">
          <form
            key={step}
            onSubmit={handleSubmit}
            noValidate
            className={`w-full max-w-xl ${direction === 'forward' ? 'nf-step-forward' : 'nf-step-back'}`}
          >
            {step === 'name' && (
              <div className="mb-6 flex items-center gap-3">
                <span className="grid size-11 place-items-center rounded-xl bg-hue-violet-soft text-hue-violet-strong">
                  <Rocket aria-hidden="true" size={22} />
                </span>
                <div>
                  <p className="font-semibold text-foreground">{t('onboarding.welcome')}</p>
                  <p className="text-sm text-muted-foreground">{t('onboarding.intro')}</p>
                </div>
              </div>
            )}

            <h1
              id={titleId}
              ref={headingRef}
              tabIndex={-1}
              className="text-3xl leading-tight font-extrabold tracking-tight text-balance focus:outline-none md:text-[40px]"
            >
              {t(STEP_TEXT[step].title)}
            </h1>
            <p className="mt-3 text-lg text-muted-foreground">
              {t(STEP_TEXT[step].help)}
              {isOptionalStep(step) && (
                <span className="ml-2 rounded-full bg-surface-muted px-2 py-0.5 align-middle text-xs font-semibold">
                  {t('onboarding.optional')}
                </span>
              )}
            </p>

            <div className="mt-8">
              {step === 'name' && (
                <NameField
                  inputRef={nameInputRef}
                  value={answers.businessName}
                  showError={showNameError}
                  onChange={(businessName) => {
                    update({ businessName });
                    if (showNameError && businessName.trim()) setShowNameError(false);
                  }}
                />
              )}

              {step === 'industry' && (
                <>
                  <ChoiceCards
                    name="industry"
                    labelledBy={titleId}
                    mode="single"
                    options={INDUSTRIES}
                    labels={industryLabels}
                    visuals={industryVisuals}
                    value={answers.industry ? [answers.industry] : []}
                    onChange={([industry]) => update({ industry: industry ?? null })}
                  />
                  {answers.industry === 'other' && (
                    <OtherField
                      label={t('onboarding.industry.otherLabel')}
                      value={answers.industryOther}
                      onChange={(industryOther) => update({ industryOther })}
                    />
                  )}
                </>
              )}

              {step === 'teamSize' && (
                <ChoiceCards
                  name="teamSize"
                  labelledBy={titleId}
                  mode="single"
                  options={TEAM_SIZES}
                  labels={teamSizeLabels}
                  visuals={teamSizeVisuals}
                  value={answers.teamSize ? [answers.teamSize] : []}
                  onChange={([teamSize]) => update({ teamSize: teamSize ?? null })}
                />
              )}

              {step === 'tools' && (
                <ChoiceCards
                  name="tools"
                  labelledBy={titleId}
                  mode="multi"
                  options={CURRENT_TOOLS}
                  labels={toolLabels}
                  visuals={toolVisuals}
                  value={answers.tools}
                  onChange={(tools) => update({ tools })}
                />
              )}

              {step === 'priority' && (
                <>
                  <ChoiceCards
                    name="priority"
                    labelledBy={titleId}
                    mode="single"
                    options={PRIORITIES}
                    labels={priorityLabels}
                    visuals={priorityVisuals}
                    value={answers.priority ? [answers.priority] : []}
                    onChange={([priority]) => update({ priority: priority ?? null })}
                  />
                  {answers.priority === 'other' && (
                    <OtherField
                      label={t('onboarding.priority.otherLabel')}
                      value={answers.priorityOther}
                      onChange={(priorityOther) => update({ priorityOther })}
                    />
                  )}
                </>
              )}
            </div>

            <div className="mt-10 flex flex-wrap items-center gap-3">
              {stepIndex > 0 && (
                <Button variant="ghost" icon={<ArrowLeft aria-hidden="true" size={18} />} onClick={goBack}>
                  {t('onboarding.back')}
                </Button>
              )}
              <span className="flex-1" />
              {isOptionalStep(step) && (
                <Button variant="ghost" onClick={handleSkip}>
                  {t('onboarding.skip')}
                </Button>
              )}
              <Button type="submit" size="lg" trailingIcon={<ArrowRight size={18} />}>
                {isLast ? t('onboarding.finish') : t('onboarding.next')}
              </Button>
            </div>
          </form>
        </main>
      </div>

      <OnboardingPreview answers={answers} stepIndex={stepIndex} />
    </div>
  );
}

type NameFieldProps = {
  inputRef: RefObject<HTMLInputElement | null>;
  value: string;
  showError: boolean;
  onChange: (value: string) => void;
};

function NameField({ inputRef, value, showError, onChange }: NameFieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div>
      <label htmlFor={id} className="text-sm font-semibold">
        {t('onboarding.name.label')}
      </label>
      <input
        id={id}
        ref={inputRef}
        type="text"
        autoComplete="organization"
        value={value}
        maxLength={MAX_BUSINESS_NAME_LENGTH}
        placeholder={t('onboarding.name.placeholder')}
        aria-invalid={showError}
        aria-describedby={showError ? errorId : undefined}
        onChange={(event) => onChange(event.target.value)}
        className="mt-2 h-14 w-full rounded-xl border border-border-strong bg-surface px-4 text-lg font-medium text-foreground shadow-control transition-[border-color,box-shadow] duration-200 placeholder:font-normal placeholder:text-muted-foreground hover:border-control-border focus:border-primary focus:shadow-[0_0_0_4px_var(--primary-tint)] aria-invalid:border-danger"
      />
      {showError && (
        <p id={errorId} className="nf-enter mt-2 flex items-center gap-1.5 text-sm font-medium text-danger">
          <CircleAlert aria-hidden="true" size={16} />
          {t('onboarding.name.required')}
        </p>
      )}
    </div>
  );
}

function OtherField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="nf-enter mt-4">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <input
        id={id}
        type="text"
        value={value}
        maxLength={MAX_OTHER_TEXT_LENGTH}
        onChange={(event) => onChange(event.target.value)}
        className="mt-2 h-12 w-full rounded-xl border border-border-strong bg-surface px-4 text-base text-foreground shadow-control transition-[border-color,box-shadow] duration-200 hover:border-control-border focus:border-primary focus:shadow-[0_0_0_4px_var(--primary-tint)]"
      />
    </div>
  );
}
