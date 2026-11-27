import {
  getJsonAtPath,
  isExpressionValue,
  type DiagnosticFix,
  type FlowDiagnostic,
  type JsonValue,
  type NodeId,
  type ObjectParameterSchema,
  type ParameterPath,
  type Result,
} from '@nodeinfinite/contracts';
import type { ScopeNode } from '@nodeinfinite/flow-rules';
import { TriangleAlert } from 'lucide-react';
import { createContext, useContext, useState, type ReactNode } from 'react';

import { Button } from '../../../../components/ui/Button';
import { Field, type FieldControlProps } from '../../../../components/ui/Field';
import { Select } from '../../../../components/ui/Select';
import { TextArea } from '../../../../components/ui/TextArea';
import { TextInput } from '../../../../components/ui/TextInput';
import { describeDiagnostic } from '../../../../i18n/describe-diagnostic';
import { t } from '../../../../i18n/t';
import type { FlowWriteError } from '../../../flow-document';
import { inferComparisonKind } from '../expression-editing';
import { ExpressionField } from '../ExpressionField';
import type { PortChangeOutcome } from '../inspector-commands';
import type { ChipNodeLookup } from '../ReferenceChips';
import {
  comparisonPartnerPath,
  convertTypedValue,
  enumOptions,
  parseTypedValue,
  typedValueKindOf,
  typedValueText,
  type FieldDescriptor,
  type TypedValueKind,
} from '../schema-form-model';
import { useFieldDraft } from '../use-field-draft';
import { BooleanField } from './BooleanField';
import { CheckboxesField } from './CheckboxesField';
import { browserTimeZone, DateTimeField } from './DateTimeField';
import { EnumField } from './EnumField';
import { ListField } from './ListField';
import { NumberField } from './NumberField';
import { ObjectField } from './ObjectField';
import { StringField } from './StringField';

/** Lo que los campos del formulario necesitan del inspector. Lo arma ParametersTab. */
export type ParameterFormApi = {
  readonly nodeId: NodeId;
  readonly nodeLabel: string;
  readonly idPrefix: string;
  readonly readOnly: boolean;
  readonly rootSchema: ObjectParameterSchema;
  readonly parameters: Readonly<Record<string, JsonValue>>;
  readonly scope: readonly ScopeNode[];
  readonly lookupNode: ChipNodeLookup;
  /** Errores visibles: después de salir del campo, o enseguida si se llegó desde un problema. */
  isRevealed(pathKey: string): boolean;
  reveal(pathKey: string): void;
  diagnosticsAt(pathKey: string): readonly FlowDiagnostic[];
  /** Escribe el valor en ese camino (con la poda de salidas y su aviso). */
  commitAt(path: ParameterPath, value: JsonValue | undefined): Result<PortChangeOutcome, FlowWriteError>;
  applyFix(fix: DiagnosticFix): void;
};

const ParameterFormContext = createContext<ParameterFormApi | null>(null);
export const ParameterFormProvider = ParameterFormContext.Provider;

function useParameterForm(): ParameterFormApi {
  const form = useContext(ParameterFormContext);
  if (form === null) throw new Error('FieldRenderer debe usarse dentro de ParameterFormProvider');
  return form;
}

/** id de DOM de un campo: el prefijo del inspector y el camino, solo con caracteres seguros. */
export function fieldDomId(prefix: string, pathKey: string): string {
  return `${prefix}-p-${pathKey.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

export function writeErrorMessage(error: FlowWriteError): string {
  switch (error.code) {
    case 'INVALID_NODE':
      return t('inspector.field.saveInvalid');
    case 'LIMIT_EXCEEDED':
      return t('inspector.field.saveTooLarge');
    case 'READ_ONLY':
      return t('inspector.field.saveReadOnly');
    default:
      return t('inspector.field.saveFailed');
  }
}

const FIXABLE: ReadonlySet<DiagnosticFix['kind']> = new Set(['convertToExpression', 'replaceReference']);

function fixLabel(fix: DiagnosticFix): string {
  return fix.kind === 'replaceReference'
    ? t('inspector.fix.replaceReference', { key: fix.toKey })
    : t('inspector.fix.convertToExpression');
}

/** Un campo del formulario generado, según su descriptor (docs/12-vista-tecnica.md §10.6). */
export function FieldRenderer({ descriptor, value }: { descriptor: FieldDescriptor; value: JsonValue | undefined }) {
  const form = useParameterForm();
  const [saveError, setSaveError] = useState<string | undefined>(undefined);
  const [localError, setLocalError] = useState<string | undefined>(undefined);
  const id = fieldDomId(form.idPrefix, descriptor.pathKey);
  const revealed = form.isRevealed(descriptor.pathKey);
  const diagnostics = revealed ? form.diagnosticsAt(descriptor.pathKey) : [];
  const context = { field: descriptor.label, node: form.nodeLabel };
  const firstError = diagnostics.find((diagnostic) => diagnostic.severity === 'error');
  const error =
    saveError ?? localError ?? (firstError !== undefined ? describeDiagnostic(firstError, context) : undefined);
  const warnings = diagnostics.filter((diagnostic) => diagnostic.severity === 'warning');
  const fixes = diagnostics.flatMap((diagnostic) =>
    diagnostic.fix !== undefined && FIXABLE.has(diagnostic.fix.kind) ? [diagnostic.fix] : [],
  );

  const commit = (next: JsonValue | undefined): boolean => {
    const written = form.commitAt(descriptor.path, next);
    setSaveError(written.ok ? undefined : writeErrorMessage(written.error));
    return written.ok;
  };
  const renderChild = (child: FieldDescriptor, childValue: JsonValue | undefined) => (
    <FieldRenderer descriptor={child} value={childValue} />
  );

  const notes = (
    <FieldNotes
      warnings={warnings.map((warning) => describeDiagnostic(warning, context))}
      fixes={fixes}
      readOnly={form.readOnly}
      onFix={form.applyFix}
    />
  );
  const { schema } = descriptor;

  if (schema.type === 'array' && descriptor.widget === 'list') {
    return (
      <div onBlur={() => form.reveal(descriptor.pathKey)}>
        <ListField
          descriptor={descriptor}
          schema={schema}
          value={value}
          id={id}
          error={error}
          readOnly={form.readOnly}
          onCommit={commit}
          renderField={renderChild}
        />
        {notes}
      </div>
    );
  }
  if (schema.type === 'object') {
    return <ObjectField descriptor={descriptor} schema={schema} value={value} error={error} renderField={renderChild} />;
  }
  if (schema.type === 'boolean' && !descriptor.expression) {
    return (
      <div data-parameter-path={descriptor.pathKey} className="flex flex-col gap-1.5" onBlur={() => form.reveal(descriptor.pathKey)}>
        <BooleanField
          fieldProps={{ id, ...(error !== undefined && { 'aria-invalid': true }) }}
          label={descriptor.label}
          value={value === true}
          readOnly={form.readOnly}
          onCommit={commit}
        />
        {descriptor.help !== undefined && <p className="text-sm text-muted-foreground">{descriptor.help}</p>}
        {error !== undefined && <p className="text-sm text-danger">{error}</p>}
        {notes}
      </div>
    );
  }

  const partnerPath = schema.type === undefined ? comparisonPartnerPath(form.rootSchema, descriptor.path) : undefined;
  const partnerKind =
    partnerPath === undefined
      ? undefined
      : inferComparisonKind(getJsonAtPath(form.parameters, partnerPath), form.scope);
  const help = fieldHelp(descriptor, partnerKind);

  const renderFixed = (fieldProps: FieldControlProps): ReactNode => {
    const fixedValue = isExpressionValue(value) ? undefined : value;
    switch (schema.type) {
      case 'string':
        if (descriptor.widget === 'select' || descriptor.widget === 'radio') {
          return (
            <EnumField
              fieldProps={fieldProps}
              widget={descriptor.widget}
              options={enumOptions(schema)}
              value={typeof fixedValue === 'string' ? fixedValue : undefined}
              readOnly={form.readOnly}
              onCommit={commit}
            />
          );
        }
        if (descriptor.widget === 'dateTime') {
          return <DateTimeField fieldProps={fieldProps} value={fixedValue} readOnly={form.readOnly} onCommit={commit} />;
        }
        return (
          <StringField
            fieldProps={fieldProps}
            schema={schema}
            widget={descriptor.widget === 'textarea' || descriptor.widget === 'code' ? descriptor.widget : 'text'}
            value={fixedValue}
            {...(descriptor.placeholder !== undefined && { placeholder: descriptor.placeholder })}
            readOnly={form.readOnly}
            onCommit={commit}
          />
        );
      case 'number':
      case 'integer':
        return (
          <NumberField
            fieldProps={fieldProps}
            value={typeof fixedValue === 'number' ? fixedValue : undefined}
            integer={schema.type === 'integer'}
            {...(descriptor.placeholder !== undefined && { placeholder: descriptor.placeholder })}
            readOnly={form.readOnly}
            onCommit={commit}
            onLocalError={setLocalError}
          />
        );
      case 'boolean':
        return (
          <BooleanField
            fieldProps={fieldProps}
            label={descriptor.label}
            value={fixedValue === true}
            readOnly={form.readOnly}
            onCommit={commit}
          />
        );
      case 'array':
        return (
          <CheckboxesField
            fieldProps={fieldProps}
            options={schema.items.type === 'string' ? enumOptions(schema.items) : []}
            value={fixedValue}
            readOnly={form.readOnly}
            onCommit={commit}
          />
        );
      case undefined:
        return (
          <AnyValueField
            fieldProps={fieldProps}
            fieldLabel={descriptor.label}
            value={fixedValue}
            inferredKind={partnerKind}
            readOnly={form.readOnly}
            onCommit={commit}
            onLocalError={setLocalError}
          />
        );
    }
  };

  const expressionEnabled = descriptor.expression || schema.type === undefined;
  return (
    <div data-parameter-path={descriptor.pathKey} onBlur={() => form.reveal(descriptor.pathKey)}>
      <Field
        id={id}
        label={descriptor.label}
        required={descriptor.required}
        help={help}
        {...(error !== undefined && { error })}
      >
        {(fieldProps) =>
          expressionEnabled ? (
            <ExpressionField
              fieldProps={fieldProps}
              fieldLabel={descriptor.label}
              schema={schema}
              value={value}
              scope={form.scope}
              lookupNode={form.lookupNode}
              readOnly={form.readOnly}
              {...(partnerKind !== undefined && { preferredKind: partnerKind })}
              onCommit={commit}
              renderFixed={renderFixed}
            />
          ) : (
            renderFixed(fieldProps)
          )
        }
      </Field>
      {notes}
    </div>
  );
}

function fieldHelp(descriptor: FieldDescriptor, partnerKind: TypedValueKind | undefined): ReactNode {
  const parts: string[] = [];
  if (descriptor.help !== undefined) parts.push(descriptor.help);
  if (descriptor.widget === 'dateTime') parts.push(t('inspector.field.dateTimeHelp', { timezone: browserTimeZone() }));
  if (partnerKind !== undefined) {
    parts.push(t('inspector.field.valueKindHelp', { kind: t(`inspector.valueKindLower.${partnerKind}`) }));
  }
  return parts.length === 0 ? undefined : parts.join(' ');
}

function FieldNotes({
  warnings,
  fixes,
  readOnly,
  onFix,
}: {
  warnings: readonly string[];
  fixes: readonly DiagnosticFix[];
  readOnly: boolean;
  onFix: (fix: DiagnosticFix) => void;
}) {
  if (warnings.length === 0 && fixes.length === 0) return null;
  return (
    <div className="mt-1.5 flex flex-col gap-1.5">
      {warnings.map((warning, index) => (
        <p key={index} className="flex items-start gap-1.5 text-sm text-warning">
          <TriangleAlert aria-hidden="true" size={16} className="mt-0.5 shrink-0" />
          <span>{warning}</span>
        </p>
      ))}
      {!readOnly && fixes.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {fixes.map((fix, index) => (
            <Button key={index} variant="secondary" size="sm" onClick={() => onFix(fix)}>
              {fixLabel(fix)}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

const KIND_OPTIONS: readonly TypedValueKind[] = ['text', 'number', 'boolean'];
const BOOLEAN_EMPTY = '';

/**
 * Un valor fijo de cualquier tipo (decisión del 2026-11-27): se elige el tipo (texto, número, sí/no) o se infiere del
 * valor con que se compara, y se guarda con ese tipo JSON. Un número nunca se guarda como texto.
 */
function AnyValueField({
  fieldProps,
  fieldLabel,
  value,
  inferredKind,
  readOnly,
  onCommit,
  onLocalError,
}: {
  fieldProps: FieldControlProps;
  fieldLabel: string;
  value: JsonValue | undefined;
  inferredKind: TypedValueKind | undefined;
  readOnly: boolean;
  onCommit: (value: JsonValue | undefined) => boolean;
  onLocalError: (message: string | undefined) => void;
}) {
  const [chosenKind, setChosenKind] = useState<TypedValueKind | undefined>(undefined);
  const kind = typedValueKindOf(value) ?? chosenKind ?? inferredKind ?? 'text';
  const kinds = kind === 'json' ? [...KIND_OPTIONS, 'json' as const] : KIND_OPTIONS;

  const changeKind = (next: string) => {
    const nextKind = kinds.find((candidate) => candidate === next);
    if (nextKind === undefined) return;
    setChosenKind(nextKind);
    onLocalError(undefined);
    if (value !== undefined) onCommit(convertTypedValue(value, nextKind));
  };

  return (
    <div className="flex gap-2">
      <div className="w-32 shrink-0">
        <Select
          aria-label={t('inspector.field.valueKind', { field: fieldLabel })}
          value={kind}
          disabled={readOnly}
          onChange={changeKind}
          options={kinds.map((option) => ({ value: option, label: t(`inspector.valueKind.${option}`) }))}
        />
      </div>
      <div className="min-w-0 flex-1">
        {kind === 'boolean' ? (
          <Select
            {...fieldProps}
            disabled={readOnly}
            value={value === true ? 'true' : value === false ? 'false' : BOOLEAN_EMPTY}
            onChange={(next) => {
              if (next !== BOOLEAN_EMPTY) onCommit(next === 'true');
            }}
            options={[
              ...(typeof value === 'boolean'
                ? []
                : [{ value: BOOLEAN_EMPTY, label: t('inspector.field.selectPlaceholder'), disabled: true }]),
              { value: 'true', label: t('inspector.field.booleanTrue') },
              { value: 'false', label: t('inspector.field.booleanFalse') },
            ]}
          />
        ) : (
          <TypedTextInput
            key={kind}
            fieldProps={fieldProps}
            kind={kind}
            value={value}
            readOnly={readOnly}
            onCommit={onCommit}
            onLocalError={onLocalError}
          />
        )}
      </div>
    </div>
  );
}

function TypedTextInput({
  fieldProps,
  kind,
  value,
  readOnly,
  onCommit,
  onLocalError,
}: {
  fieldProps: FieldControlProps;
  kind: Exclude<TypedValueKind, 'boolean'>;
  value: JsonValue | undefined;
  readOnly: boolean;
  onCommit: (value: JsonValue | undefined) => boolean;
  onLocalError: (message: string | undefined) => void;
}) {
  const draft = useFieldDraft<string>({
    value: typedValueText(value),
    commitOnEnter: kind !== 'json',
    onCommit: (text) => {
      const parsed = parseTypedValue(kind, text);
      if (!parsed.ok) {
        onLocalError(t(parsed.reason === 'notNumber' ? 'inspector.field.notNumber' : 'inspector.field.notJson'));
        return false;
      }
      onLocalError(undefined);
      return onCommit(parsed.value === '' ? undefined : parsed.value);
    },
  });
  if (kind === 'json') {
    return (
      <TextArea
        {...fieldProps}
        mono
        rows={3}
        value={draft.draft}
        onChange={draft.setDraft}
        onBlur={draft.onBlur}
        readOnly={readOnly}
        spellCheck={false}
      />
    );
  }
  return (
    <TextInput
      {...fieldProps}
      {...(kind === 'number' && { inputMode: 'decimal' as const })}
      value={draft.draft}
      onChange={draft.setDraft}
      onBlur={draft.onBlur}
      onKeyDown={draft.onKeyDown}
      readOnly={readOnly}
    />
  );
}
