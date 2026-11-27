import type { ProcessDraft } from '@nodeinfinite/contracts';
import {
  Check,
  GitBranch,
  Info,
  Loader2,
  PanelRightClose,
  Plus,
  RefreshCw,
  SendHorizontal,
  Sparkles,
  WandSparkles,
  Workflow,
} from 'lucide-react';
import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent } from 'react';

import { Button } from '../../components/ui/Button';
import { IconButton } from '../../components/ui/IconButton';
import { t } from '../../i18n/t';
import { cx } from '../../shared/dom';
import { SEQUENCE_HUES, hueClasses } from '../../shared/palette';
import type { PresenceState } from '../../shared/use-presence';
import type { AssistantConversation, ChatMessage } from './use-assistant-conversation';
import type { LocalModelStatus } from './use-local-model';

export const ASSISTANT_PANEL_ID = 'assistant-panel';

type AssistantPanelProps = {
  presence: PresenceState;
  conversation: AssistantConversation;
  modelStatus: LocalModelStatus;
  onSelectModel: (model: string) => void;
  onRecheckModel: () => void;
  onClose: () => void;
  /** Agrega el borrador al tablero y devuelve el id del marco creado. */
  onAcceptDraft: (draft: ProcessDraft) => string;
  onShowElement: (elementId: string) => void;
  /** Al montarse, el foco va al campo del mensaje. No, si vuelve solo porque se cerró el panel del paso. */
  autoFocus?: boolean;
};

/** Panel desplegable del asistente: se le cuentan procesos y los dibuja en el tablero. */
export function AssistantPanel({
  presence,
  conversation,
  modelStatus,
  onSelectModel,
  onRecheckModel,
  onClose,
  onAcceptDraft,
  onShowElement,
  autoFocus = true,
}: AssistantPanelProps) {
  const [input, setInput] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const logRef = useRef<HTMLOListElement>(null);
  const inputId = useId();
  const hintId = `${inputId}-hint`;
  const { messages, pending } = conversation;

  const [focusOnMount] = useState(autoFocus);
  useEffect(() => {
    if (focusOnMount) inputRef.current?.focus();
  }, [focusOnMount]);

  // Siempre a la vista el último mensaje.
  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [messages.length, pending]);

  const submit = () => {
    if (!input.trim() || pending) return;
    void conversation.send(input);
    setInput('');
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey) return;
    // Con teclados IME, Enter confirma la composición del texto: no se envía.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    submit();
  };

  return (
    <aside
      id={ASSISTANT_PANEL_ID}
      aria-label={t('assistant.title')}
      className={cx(
        'flex w-full max-w-100 shrink-0 flex-col border-l border-border bg-surface',
        'max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-(--z-index-panel) max-lg:shadow-overlay',
        presence === 'leaving' ? 'nf-panel-out' : 'nf-panel-in',
      )}
    >
      <header className="flex items-start gap-3 border-b border-border px-4 py-3.5">
        <span
          aria-hidden="true"
          className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-gradient text-white shadow-brand"
        >
          <Sparkles size={20} strokeWidth={2.25} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base leading-tight font-bold">{t('assistant.title')}</h2>
          <ModelStatus status={modelStatus} onSelectModel={onSelectModel} onRecheck={onRecheckModel} />
        </div>
        <IconButton
          label={t('home.assistant.close')}
          icon={<PanelRightClose size={20} />}
          onClick={onClose}
        />
      </header>

      <ol
        ref={logRef}
        role="log"
        aria-label={t('assistant.messagesLabel')}
        className="flex-1 space-y-5 overflow-y-auto bg-background/60 px-4 py-5"
      >
        {messages.map((message) => (
          <MessageItem
            key={message.id}
            message={message}
            onUseExample={(example) => {
              setInput(example);
              inputRef.current?.focus();
            }}
            onAccept={(id, draft) => conversation.markAdded(id, onAcceptDraft(draft))}
            onDiscard={conversation.markDiscarded}
            onShowElement={onShowElement}
          />
        ))}
        {pending && (
          <li className="nf-enter flex items-center gap-2.5">
            <AssistantAvatar />
            <span className="inline-flex items-center gap-1 rounded-2xl rounded-bl-sm border border-border bg-surface px-3.5 py-3">
              <span className="sr-only">{t('assistant.thinking')}</span>
              {[0, 1, 2].map((dot) => (
                <span
                  key={dot}
                  aria-hidden="true"
                  className="nf-typing-dot size-1.5 rounded-full bg-muted-foreground"
                  style={{ '--i': dot } as CSSProperties}
                />
              ))}
            </span>
          </li>
        )}
      </ol>

      <form onSubmit={handleSubmit} className="border-t border-border bg-surface p-3">
        <label htmlFor={inputId} className="sr-only">
          {t('assistant.input.label')}
        </label>
        <div className="flex items-end gap-2 rounded-2xl border border-border-strong bg-background p-2 shadow-control transition-[border-color,box-shadow] duration-200 focus-within:border-primary focus-within:shadow-[0_0_0_4px_var(--primary-tint)]">
          <textarea
            id={inputId}
            ref={inputRef}
            rows={2}
            value={input}
            placeholder={t('assistant.input.placeholder')}
            aria-describedby={hintId}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={handleKeyDown}
            className="max-h-40 min-h-11 flex-1 resize-none bg-transparent px-1.5 py-1 text-base text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          <IconButton
            type="submit"
            label={t('assistant.send')}
            tooltipSide="top"
            icon={<SendHorizontal size={18} />}
            disabled={!input.trim() || pending}
            className="rounded-xl bg-primary text-primary-foreground shadow-button hover:bg-primary-strong disabled:bg-border-strong disabled:text-muted-foreground disabled:shadow-none disabled:hover:bg-border-strong"
          />
        </div>
        <p id={hintId} className="mt-1.5 px-1 text-xs text-muted-foreground">
          {t('assistant.input.hint')}
        </p>
      </form>
    </aside>
  );
}

function AssistantAvatar() {
  return (
    <span
      aria-hidden="true"
      className="grid size-7 shrink-0 place-items-center self-start rounded-full bg-brand-gradient text-white"
    >
      <Sparkles size={14} strokeWidth={2.5} />
    </span>
  );
}

type ModelStatusProps = {
  status: LocalModelStatus;
  onSelectModel: (model: string) => void;
  onRecheck: () => void;
};

function ModelStatus({ status, onSelectModel, onRecheck }: ModelStatusProps) {
  const selectId = useId();

  if (status.state === 'checking') {
    return (
      <p className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
        <Loader2 aria-hidden="true" size={12} className="animate-spin" />
        {t('assistant.status.checking')}
      </p>
    );
  }

  if (status.state === 'available') {
    return (
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-hue-emerald-soft px-2.5 py-0.5 text-xs font-semibold text-hue-emerald-strong">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-hue-emerald-strong" />
          {t('assistant.status.localAi', { model: status.selected })}
        </span>
        {status.models.length > 1 && (
          <>
            <label htmlFor={selectId} className="sr-only">
              {t('assistant.model.label')}
            </label>
            <select
              id={selectId}
              value={status.selected}
              onChange={(event) => onSelectModel(event.target.value)}
              className="h-7 rounded-lg border border-border-strong bg-surface px-2 text-xs font-medium text-foreground"
            >
              {status.models.map((model) => (
                <option key={model} value={model}>
                  {model}
                </option>
              ))}
            </select>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="mt-1">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
        <span aria-hidden="true" className="size-1.5 rounded-full bg-control-border" />
        {t('assistant.status.basic')}
      </span>
      <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{t('assistant.status.basicHelp')}</p>
      <button
        type="button"
        onClick={onRecheck}
        className="group mt-1 inline-flex items-center gap-1 rounded text-xs font-semibold text-primary underline-offset-2 hover:underline"
      >
        <RefreshCw aria-hidden="true" size={12} className="transition-transform duration-300 group-hover:rotate-90" />
        {t('assistant.status.retry')}
      </button>
    </div>
  );
}

type MessageItemProps = {
  message: ChatMessage;
  onUseExample: (example: string) => void;
  onAccept: (messageId: string, draft: ProcessDraft) => void;
  onDiscard: (messageId: string) => void;
  onShowElement: (elementId: string) => void;
};

function MessageItem({ message, onUseExample, onAccept, onDiscard, onShowElement }: MessageItemProps) {
  if (message.role === 'user') {
    return (
      <li className="nf-enter flex justify-end">
        <p className="sr-only">{t('assistant.you')}:</p>
        <p className="max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-3.5 py-2.5 text-[15px] whitespace-pre-wrap text-primary-foreground shadow-button">
          {message.text}
        </p>
      </li>
    );
  }

  return (
    <li className="nf-enter flex gap-2.5">
      <AssistantAvatar />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
        <p className="sr-only">{t('assistant.title')}:</p>
        <div className="max-w-full rounded-2xl rounded-tl-sm border border-border bg-surface px-3.5 py-2.5 text-[15px] text-foreground shadow-control">
          <p className="whitespace-pre-wrap">{message.text}</p>
          {message.example && (
            <div className="mt-3 rounded-xl bg-hue-violet-soft/60 p-3 text-sm">
              <p className="text-foreground">{t('assistant.example', { example: message.example })}</p>
              <button
                type="button"
                onClick={() => onUseExample(message.example ?? '')}
                className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-xs font-semibold text-hue-violet-strong shadow-control transition-[translate,box-shadow] duration-150 hover:-translate-y-px hover:shadow-raised active:translate-y-0"
              >
                <WandSparkles aria-hidden="true" size={14} />
                {t('assistant.useExample')}
              </button>
            </div>
          )}
        </div>

        {message.notice && (
          <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
            <Info aria-hidden="true" size={14} className="mt-px shrink-0" />
            {message.notice}
          </p>
        )}

        {message.draft && (
          <DraftCard
            draft={message.draft}
            state={message.draftState}
            onAccept={() => message.draft && onAccept(message.id, message.draft)}
            onDiscard={() => onDiscard(message.id)}
            onShow={message.frameId ? () => onShowElement(message.frameId ?? '') : undefined}
          />
        )}
      </div>
    </li>
  );
}

type DraftCardProps = {
  draft: ProcessDraft;
  state: 'pending' | 'added' | 'discarded';
  onAccept: () => void;
  onDiscard: () => void;
  onShow: (() => void) | undefined;
};

function DraftCard({ draft, state, onAccept, onDiscard, onShow }: DraftCardProps) {
  return (
    <div
      className={cx(
        'nf-enter w-full overflow-hidden rounded-2xl border border-border bg-surface shadow-raised transition-opacity duration-200',
        state === 'discarded' && 'opacity-60',
      )}
    >
      <div aria-hidden="true" className="h-1 bg-brand-gradient" />
      <div className="p-3.5">
        <p className="flex items-center gap-2 font-bold">
          <span aria-hidden="true" className={cx('grid size-7 place-items-center rounded-lg', hueClasses.teal.tile)}>
            <Workflow size={16} strokeWidth={2.25} />
          </span>
          {t('assistant.draft.title', { name: draft.name })}
        </p>
        <ol aria-label={t('assistant.draft.stepsLabel')} className="mt-3 space-y-2">
          {draft.steps.map((step, index) => {
            const hue = SEQUENCE_HUES[index % SEQUENCE_HUES.length] ?? 'teal';
            return (
              <li
                key={`${index}-${step.text}`}
                style={{ '--i': index } as CSSProperties}
                className="nf-stagger flex items-start gap-2.5 text-sm"
              >
                <span
                  aria-hidden="true"
                  className={cx(
                    'grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold tabular-nums',
                    hueClasses[hue].tile,
                  )}
                >
                  {index + 1}
                </span>
                <span className="flex-1 pt-0.5 font-medium">{step.text}</span>
                {step.kind === 'decision' && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-hue-amber-soft px-2 py-0.5 text-xs font-semibold text-hue-amber-strong">
                    <GitBranch aria-hidden="true" size={12} />
                    {t('assistant.draft.decision')}
                  </span>
                )}
              </li>
            );
          })}
        </ol>

        {state === 'pending' && (
          <div className="mt-4 flex flex-wrap gap-2">
            <Button size="sm" icon={<Plus aria-hidden="true" size={16} />} onClick={onAccept}>
              {t('assistant.draft.add')}
            </Button>
            <Button size="sm" variant="ghost" onClick={onDiscard}>
              {t('assistant.draft.discard')}
            </Button>
          </div>
        )}
        {state === 'added' && (
          <p className="nf-enter mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-hue-emerald-soft px-2.5 py-1 font-semibold text-hue-emerald-strong">
              <Check aria-hidden="true" size={14} strokeWidth={3} />
              {t('assistant.draft.added')}
            </span>
            {onShow && (
              <button
                type="button"
                onClick={onShow}
                className="font-semibold text-primary underline-offset-2 hover:underline"
              >
                {t('assistant.draft.show')}
              </button>
            )}
          </p>
        )}
        {state === 'discarded' && <p className="mt-4 text-sm text-muted-foreground">{t('assistant.draft.discarded')}</p>}
      </div>
    </div>
  );
}
