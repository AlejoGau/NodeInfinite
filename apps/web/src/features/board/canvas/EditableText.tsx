import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

import { cx } from '../../../shared/dom';

type EditableTextProps = {
  value: string;
  editing: boolean;
  multiline: boolean;
  maxLength: number;
  placeholder: string;
  ariaLabel: string;
  className?: string | undefined;
  onCommit: (value: string) => void;
  onDone: () => void;
};

/**
 * Texto de un elemento que se edita en el lugar. Salir del campo (clic afuera, Esc) guarda, como en
 * una pizarra. En textos de varias líneas, Enter agrega una línea y Ctrl/Cmd + Enter termina.
 */
export function EditableText({ value, editing, placeholder, className, ...editorProps }: EditableTextProps) {
  if (editing) return <TextEditor value={value} className={className} {...editorProps} />;
  return (
    <div className={cx('break-words whitespace-pre-wrap', !value && 'text-canvas-muted italic', className)}>
      {value || placeholder}
    </div>
  );
}

type TextEditorProps = Omit<EditableTextProps, 'editing' | 'placeholder'>;

/** Se monta al entrar en edición: arranca con el valor actual y lo que se escribe gana hasta terminar. */
function TextEditor({ value, multiline, maxLength, ariaLabel, className, onCommit, onDone }: TextEditorProps) {
  const [draft, setDraft] = useState(value);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const finishedRef = useRef(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.select();
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const finish = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    if (draft !== value) onCommit(draft);
    onDone();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      finish();
      return;
    }
    if (event.key === 'Enter' && (!multiline || event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      finish();
    }
  };

  return (
    <textarea
      ref={textareaRef}
      value={draft}
      maxLength={maxLength}
      aria-label={ariaLabel}
      rows={multiline ? undefined : 1}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={finish}
      onKeyDown={handleKeyDown}
      className={cx(
        'nodrag nopan nowheel block w-full resize-none bg-transparent focus:outline-none',
        multiline && 'h-full',
        className,
      )}
    />
  );
}
