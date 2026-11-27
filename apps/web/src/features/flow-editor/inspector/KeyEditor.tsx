import type { FlowNode } from '@nodeinfinite/contracts';
import { deriveNodeKey } from '@nodeinfinite/flow-rules';
import { useRef, useState, type KeyboardEvent } from 'react';

import { Button } from '../../../components/ui/Button';
import { Field } from '../../../components/ui/Field';
import { TextInput } from '../../../components/ui/TextInput';
import { useToast } from '../../../components/ui/toast';
import { undoToastAction } from '../../../components/ui/undo-toast-action';
import { t } from '../../../i18n/t';
import type { FlowSnapshot, FlowStore } from '../../flow-document';
import { previewKeyRename, renameKey } from './inspector-commands';

export type KeyEditorProps = {
  store: FlowStore;
  snapshot: FlowSnapshot;
  node: FlowNode;
  idPrefix: string;
  readOnly: boolean;
};

function referencesText(count: number): string {
  return count === 1
    ? t('inspector.count.referenceOne', { count })
    : t('inspector.count.referenceOther', { count });
}

function nodesText(count: number): string {
  return count === 1 ? t('inspector.count.nodeOne', { count }) : t('inspector.count.nodeOther', { count });
}

/**
 * La clave del nodo (docs/12-vista-tecnica.md §10.6): se ve en Fira Code con «Cambiar». En edición valida mientras se
 * escribe, muestra la vista previa del renombre sin aplicarlo y ofrece la clave derivada del label. `Enter` o
 * «Cambiar clave» aplica en una sola transacción; `Esc` cancela.
 */
export function KeyEditor({ store, snapshot, node, idPrefix, readOnly }: KeyEditorProps) {
  const showToast = useToast();
  const [draft, setDraft] = useState<string | null>(null);
  const changeButton = useRef<HTMLButtonElement | null>(null);
  const inputId = `${idPrefix}-key`;

  const close = () => {
    setDraft(null);
    requestAnimationFrame(() => changeButton.current?.focus());
  };

  if (draft === null) {
    return (
      <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <span>{t('inspector.key.current')}</span>
        <code className="font-mono text-foreground">{node.key}</code>
        {!readOnly && (
          <button
            ref={changeButton}
            type="button"
            aria-label={t('inspector.key.changeAria', { key: node.key })}
            onClick={() => setDraft(node.key)}
            className="rounded-md px-1.5 py-0.5 text-sm font-semibold text-primary transition-colors duration-150 hover:bg-surface-muted"
          >
            {t('inspector.key.change')}
          </button>
        )}
      </p>
    );
  }

  const plan = previewKeyRename(snapshot.definition, node.id, draft);
  const unchanged = draft === node.key;
  const ownerLabel =
    !plan.ok && plan.error.code === 'KEY_TAKEN'
      ? (snapshot.nodesById.get(plan.error.nodeId)?.label ?? '')
      : '';
  const error = unchanged
    ? undefined
    : !plan.ok && plan.error.code === 'KEY_INVALID'
      ? t('inspector.key.invalid')
      : !plan.ok && plan.error.code === 'KEY_TAKEN'
        ? t('inspector.key.taken', { node: ownerLabel })
        : undefined;
  const otherKeys = new Set(
    snapshot.definition.nodes.filter((other) => other.id !== node.id).map((other) => other.key),
  );
  const derived = deriveNodeKey(node.label, otherKeys, node.type);
  const preview =
    plan.ok && !unchanged
      ? plan.value.replacedReferences > 0
        ? t('inspector.key.preview', {
            references: referencesText(plan.value.replacedReferences),
            nodes: nodesText(plan.value.affectedNodes),
          })
        : t('inspector.key.previewNone')
      : undefined;

  const apply = () => {
    if (unchanged) {
      close();
      return;
    }
    if (error !== undefined) return;
    const renamed = renameKey(store, node.id, draft);
    if (!renamed.ok) {
      showToast(t('inspector.key.failed'), { tone: 'warning' });
      return;
    }
    const { replacedReferences, skippedInterpolations } = renamed.value;
    const skipped =
      skippedInterpolations === 0
        ? ''
        : skippedInterpolations === 1
          ? t('inspector.key.skippedOne')
          : t('inspector.key.skippedOther', { count: skippedInterpolations });
    const message =
      replacedReferences > 0
        ? t('inspector.key.changed', { references: referencesText(replacedReferences) })
        : t('inspector.key.changedNone');
    const step = store.latestStep('flowEditor');
    showToast(message + skipped, {
      action: undoToastAction(t('inspector.undo'), () => store.undoStep(step), showToast),
    });
    close();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      apply();
    } else if (event.key === 'Escape') {
      // Cancela la edición; el inspector no se cierra.
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <Field
        id={inputId}
        label={t('inspector.key.label')}
        help={preview ?? t('inspector.key.help')}
        {...(error !== undefined && { error })}
      >
        {(fieldProps) => (
          <TextInput
            {...fieldProps}
            autoFocus
            value={draft}
            onChange={(next) => setDraft(next.trim())}
            onKeyDown={onKeyDown}
            spellCheck={false}
            autoComplete="off"
            className="font-mono"
          />
        )}
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" size="sm" aria-disabled={error !== undefined || undefined} onClick={apply}>
          {t('inspector.key.apply')}
        </Button>
        <Button variant="ghost" size="sm" onClick={close}>
          {t('inspector.key.cancel')}
        </Button>
        {derived !== node.key && derived !== draft && (
          <Button variant="ghost" size="sm" onClick={() => setDraft(derived)}>
            {t('inspector.key.useDerived', { key: derived })}
          </Button>
        )}
      </div>
    </div>
  );
}
