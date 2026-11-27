import { isExpressionValue, type JsonValue, type ParameterSchema } from '@nodeinfinite/contracts';
import { completionProviderFor, type ScopeNode } from '@nodeinfinite/flow-rules';
import { getCompletions, type CompletionItem } from '@nodeinfinite/expressions';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

import type { FieldControlProps } from '../../../components/ui/Field';
import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { TextArea } from '../../../components/ui/TextArea';
import { useToast } from '../../../components/ui/toast';
import { t } from '../../../i18n/t';
import { CompletionList, completionOptionId } from './CompletionList';
import { DataPicker } from './DataPicker';
import {
  insertAtCursor,
  insertReference,
  modeOf,
  shouldOpenCompletions,
  toExpression,
  toFixed,
  type EditMode,
  type TextSelection,
} from './expression-editing';
import { ReferenceChips, type ChipNodeLookup } from './ReferenceChips';
import { textAreaRows, type TypedValueKind } from './schema-form-model';
import { useFieldDraft } from './use-field-draft';

export type ExpressionFieldProps = {
  /** Los atributos de su Field: el editor (o el control fijo) es el control del campo. */
  fieldProps: FieldControlProps;
  /** Título del campo, para «Modo de «Para»». */
  fieldLabel: string;
  schema: ParameterSchema;
  value: JsonValue | undefined;
  /** Los ancestros del nodo: el autocompletado y el selector de datos solo ofrecen estos. */
  scope: readonly ScopeNode[];
  lookupNode: ChipNodeLookup;
  readOnly: boolean;
  /** En un campo de cualquier valor, el tipo con que se guarda un texto fijo al volver de Expresión. */
  preferredKind?: TypedValueKind;
  /** `undefined` borra el parámetro. Devuelve false si el documento rechazó el valor. */
  onCommit: (value: JsonValue | undefined) => boolean;
  /** El control del modo Fijo. */
  renderFixed: (fieldProps: FieldControlProps) => ReactNode;
};

type CompletionState = {
  readonly replaceFrom: number;
  readonly replaceTo: number;
  readonly items: readonly CompletionItem[];
  readonly active: number;
};

/** Un campo de cualquier valor empieza en Expresión (§10.6); los demás, en Fijo. */
function initialMode(schema: ParameterSchema): EditMode {
  return schema.type === undefined ? 'expression' : 'fixed';
}

/**
 * Campo con conmutador Fijo | Expresión (docs/12-vista-tecnica.md §10.6): editor mono con autocompletado, chips de
 * las referencias y «Insertar dato».
 */
export function ExpressionField({
  fieldProps,
  fieldLabel,
  schema,
  value,
  scope,
  lookupNode,
  readOnly,
  preferredKind,
  onCommit,
  renderFixed,
}: ExpressionFieldProps) {
  const showToast = useToast();
  // Sin valor, el modo es local; con valor, lo dice el valor (así un cambio de afuera cambia el modo).
  const [emptyMode, setEmptyMode] = useState<EditMode>(() => initialMode(schema));
  const mode = modeOf(value) ?? emptyMode;
  // Al insertar un dato en Fijo, el editor de Expresión se monta con el cursor al final de lo insertado.
  const [insertedCursor, setInsertedCursor] = useState<number | null>(null);

  const changeMode = (next: EditMode) => {
    if (next === mode || readOnly) return;
    if (next === 'expression') {
      if (value === undefined) setEmptyMode('expression');
      else onCommit(toExpression(value));
      return;
    }
    if (!isExpressionValue(value)) {
      setEmptyMode('fixed');
      return;
    }
    const previous = value;
    const converted = toFixed(previous, schema, preferredKind);
    setEmptyMode('fixed');
    if (!onCommit(converted.value)) return;
    if (converted.lost) {
      showToast(t('inspector.mode.expressionRemoved'), {
        action: { label: t('inspector.undo'), onAction: () => onCommit(previous) },
      });
    }
  };

  const insert = (template: string) => {
    const edit = insertReference(value, null, template);
    if (onCommit({ $expr: edit.text })) setInsertedCursor(edit.cursor);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex justify-end">
        <SegmentedControl<EditMode>
          label={t('inspector.mode.label', { field: fieldLabel })}
          size="sm"
          value={mode}
          onChange={changeMode}
          options={[
            { value: 'fixed', label: t('inspector.mode.fixed'), disabled: readOnly },
            { value: 'expression', label: t('inspector.mode.expression'), disabled: readOnly },
          ]}
        />
      </div>
      {mode === 'expression' ? (
        <ExpressionEditor
          fieldProps={fieldProps}
          fieldLabel={fieldLabel}
          template={isExpressionValue(value) ? value.$expr : ''}
          scope={scope}
          lookupNode={lookupNode}
          readOnly={readOnly}
          initialCursor={insertedCursor}
          onCommit={(template) => onCommit({ $expr: template })}
        />
      ) : (
        <>
          {renderFixed(fieldProps)}
          {!readOnly && (
            <div className="flex">
              <DataPicker scope={scope} onInsert={insert} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ExpressionEditor({
  fieldProps,
  fieldLabel,
  template,
  scope,
  lookupNode,
  readOnly,
  initialCursor,
  onCommit,
}: {
  fieldProps: FieldControlProps;
  fieldLabel: string;
  template: string;
  scope: readonly ScopeNode[];
  lookupNode: ChipNodeLookup;
  readOnly: boolean;
  initialCursor: number | null;
  onCommit: (template: string) => boolean;
}) {
  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  const pendingCursor = useRef<number | null>(initialCursor);
  const listId = useId();
  const draft = useFieldDraft<string>({ value: template, onCommit });
  const provider = useMemo(() => completionProviderFor(scope, { inContainer: false }), [scope]);
  const [completion, setCompletion] = useState<CompletionState | null>(null);
  const selection = useRef<TextSelection | null>(null);

  // Después de insertar (sugerencia o dato), el cursor queda al final de lo insertado.
  useEffect(() => {
    const cursor = pendingCursor.current;
    const editor = editorRef.current;
    if (cursor === null || editor === null) return;
    pendingCursor.current = null;
    editor.focus();
    editor.setSelectionRange(cursor, cursor);
  });

  const rememberSelection = () => {
    const editor = editorRef.current;
    if (editor) selection.current = { start: editor.selectionStart, end: editor.selectionEnd };
  };

  const openCompletions = (text: string, cursor: number) => {
    const result = getCompletions(text, cursor, provider);
    setCompletion(
      result === null || result.items.length === 0
        ? null
        : { replaceFrom: result.replaceFrom, replaceTo: result.replaceTo, items: result.items, active: 0 },
    );
  };

  const onChange = (text: string) => {
    draft.setDraft(text);
    const cursor = editorRef.current?.selectionStart ?? text.length;
    selection.current = { start: cursor, end: cursor };
    if (completion !== null || shouldOpenCompletions(text, cursor)) openCompletions(text, cursor);
  };

  const accept = (index: number) => {
    const item = completion?.items[index];
    if (completion === null || item === undefined) return;
    const edit = insertAtCursor(
      draft.draft,
      { start: completion.replaceFrom, end: completion.replaceTo },
      item.insertText,
    );
    draft.setDraft(edit.text);
    selection.current = { start: edit.cursor, end: edit.cursor };
    pendingCursor.current = edit.cursor;
    setCompletion(null);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === ' ' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      const cursor = event.currentTarget.selectionStart;
      openCompletions(draft.draft, cursor);
      return;
    }
    if (completion === null) return;
    const count = completion.items.length;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setCompletion({ ...completion, active: (completion.active + step + count) % count });
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      accept(completion.active);
    } else if (event.key === 'Escape') {
      // Cierra solo las sugerencias: el inspector no se entera.
      event.preventDefault();
      event.stopPropagation();
      setCompletion(null);
    }
  };

  const insertFromPicker = (reference: string) => {
    const edit = insertAtCursor(
      draft.draft,
      selection.current ?? { start: draft.draft.length, end: draft.draft.length },
      reference,
    );
    draft.setDraft(edit.text);
    draft.commit();
    selection.current = { start: edit.cursor, end: edit.cursor };
    pendingCursor.current = edit.cursor;
  };

  const open = completion !== null;
  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <TextArea
          {...fieldProps}
          ref={editorRef}
          mono
          rows={textAreaRows(draft.draft, 1, 8)}
          value={draft.draft}
          onChange={onChange}
          onBlur={() => {
            setCompletion(null);
            draft.onBlur();
          }}
          onKeyDown={onKeyDown}
          onSelect={rememberSelection}
          onClick={rememberSelection}
          readOnly={readOnly}
          spellCheck={false}
          autoComplete="off"
          placeholder={t('inspector.expression.placeholder')}
          aria-autocomplete="list"
          aria-controls={open ? listId : undefined}
          aria-activedescendant={open ? completionOptionId(listId, completion.active) : undefined}
        />
        {open && (
          <CompletionList
            id={listId}
            label={t('inspector.expression.completions', { field: fieldLabel })}
            items={completion.items}
            activeIndex={completion.active}
            onChoose={accept}
            onActivate={(index) => setCompletion({ ...completion, active: index })}
          />
        )}
      </div>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <ReferenceChips
          template={draft.draft}
          lookupNode={lookupNode}
          label={t('inspector.chips.label', { field: fieldLabel })}
        />
        {!readOnly && (
          <div className="ml-auto flex">
            <DataPicker scope={scope} onInsert={insertFromPicker} />
          </div>
        )}
      </div>
    </div>
  );
}
