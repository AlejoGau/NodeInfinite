import { MAX_AUTOMATION_NOTE_LENGTH } from '@nodeinfinite/contracts';
import { useId, useState, type FormEvent, type RefObject } from 'react';

import { Button } from '../../../components/ui/Button';
import { Popover } from '../../../components/ui/Popover';
import { TextArea } from '../../../components/ui/TextArea';
import { t } from '../../../i18n/t';

type AutomationRequestPopoverProps = {
  anchorRef: RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  onSubmit: (note: string) => void;
};

/** «Quiero que esto se haga solo» (docs/12-vista-tecnica.md §10.14): una nota opcional para quien lo automatice. */
export function AutomationRequestPopover({
  anchorRef,
  open,
  onClose,
  onSubmit,
}: AutomationRequestPopoverProps) {
  const titleId = useId();
  const noteId = useId();
  const counterId = useId();
  const [note, setNote] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit(note);
    setNote('');
  };

  return (
    <Popover
      anchorRef={anchorRef}
      open={open}
      onClose={onClose}
      placement="bottom-start"
      labelledBy={titleId}
    >
      <form onSubmit={submit} className="flex w-80 max-w-full flex-col gap-3 p-4 text-foreground">
        <h2 id={titleId} className="font-semibold">
          {t('conversion.request.title')}
        </h2>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={noteId} className="text-sm font-medium">
            {t('conversion.request.noteLabel')}
          </label>
          <TextArea
            id={noteId}
            value={note}
            onChange={(value) => setNote(value.slice(0, MAX_AUTOMATION_NOTE_LENGTH))}
            maxLength={MAX_AUTOMATION_NOTE_LENGTH}
            rows={3}
            autoFocus
            aria-describedby={counterId}
          />
          <p id={counterId} className="self-end text-xs text-muted-foreground">
            {t('conversion.request.counter', { count: note.length, max: MAX_AUTOMATION_NOTE_LENGTH })}
          </p>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" size="sm" variant="ghost" onClick={onClose}>
            {t('conversion.request.cancel')}
          </Button>
          <Button type="submit" size="sm">
            {t('conversion.request.submit')}
          </Button>
        </div>
      </form>
    </Popover>
  );
}
