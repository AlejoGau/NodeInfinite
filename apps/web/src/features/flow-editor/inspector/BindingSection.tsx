import type { CatalogIndex, NodeId } from '@nodeinfinite/contracts';
import type { SuggestedEdge } from '@nodeinfinite/flow-rules';
import { Cable, Link2, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { Button } from '../../../components/ui/Button';
import { Field } from '../../../components/ui/Field';
import { Select } from '../../../components/ui/Select';
import { useToast } from '../../../components/ui/toast';
import { undoToastAction } from '../../../components/ui/undo-toast-action';
import { t } from '../../../i18n/t';
import type { FlowSnapshot, FlowStore } from '../../flow-document';
import { connectSuggested } from './inspector-commands';

export type BindingBoard = {
  readonly label: (elementId: string) => string | undefined;
  readonly unboundSteps: readonly { readonly id: string; readonly label: string }[];
  readonly suggestedEdges: readonly SuggestedEdge[];
};

export type BindingSectionProps = {
  store: FlowStore;
  catalog: CatalogIndex;
  snapshot: FlowSnapshot;
  nodeId: NodeId;
  board: BindingBoard;
  idPrefix: string;
  readOnly: boolean;
  onShowInBoard: (elementId: string) => void;
  onDeleteNode: (nodeId: NodeId) => void;
  onOpenConnections: (nodeId: NodeId) => void;
};

const REJECTION_KEYS = {
  SAME_NODE: 'inspector.reject.SAME_NODE',
  NODE_NOT_FOUND: 'inspector.reject.NODE_NOT_FOUND',
  UNKNOWN_SOURCE_PORT: 'inspector.reject.UNKNOWN_SOURCE_PORT',
  UNKNOWN_TARGET_PORT: 'inspector.reject.UNKNOWN_TARGET_PORT',
  TARGET_IS_TRIGGER: 'inspector.reject.TARGET_IS_TRIGGER',
  DUPLICATE: 'inspector.reject.DUPLICATE',
  WOULD_CREATE_CYCLE: 'inspector.reject.WOULD_CREATE_CYCLE',
} as const;

function isKnownRejection(code: string): code is keyof typeof REJECTION_KEYS {
  return Object.hasOwn(REJECTION_KEYS, code);
}

function rejectionReason(code: string): string {
  return isKnownRejection(code) ? t(REJECTION_KEYS[code]) : t('inspector.reject.other');
}

/**
 * Pie del inspector: el vínculo con el paso del tablero (ver, desvincular con «Deshacer» o vincular a un paso sin
 * vincular), las conexiones que sugiere el tablero, «Conexiones…» y «Eliminar nodo».
 */
export function BindingSection({
  store,
  catalog,
  snapshot,
  nodeId,
  board,
  idPrefix,
  readOnly,
  onShowInBoard,
  onDeleteNode,
  onOpenConnections,
}: BindingSectionProps) {
  const showToast = useToast();
  const [stepId, setStepId] = useState('');
  const [bindError, setBindError] = useState<string | undefined>(undefined);
  const binding = snapshot.bindingByNodeId.get(nodeId);
  const stepLabel = (elementId: string) => board.label(elementId) ?? t('inspector.binding.unnamed');
  const suggestions = board.suggestedEdges.filter(
    (edge) => edge.source.nodeId === nodeId || edge.target.nodeId === nodeId,
  );
  const selectedStep = board.unboundSteps.some((step) => step.id === stepId) ? stepId : '';

  const unbind = (elementId: string) => {
    if (readOnly || !store.unbindElement(elementId, 'flowEditor')) return;
    const step = store.latestStep('flowEditor');
    showToast(t('inspector.binding.unboundToast', { label: stepLabel(elementId) }), {
      action: undoToastAction(t('inspector.undo'), () => store.undoStep(step), showToast),
    });
  };

  const bind = () => {
    if (readOnly || selectedStep === '') return;
    const bound = store.bindElement(selectedStep, [nodeId], 'flowEditor');
    if (!bound.ok) {
      setBindError(t('inspector.binding.bindFailed'));
      return;
    }
    setBindError(undefined);
    setStepId('');
    const step = store.latestStep('flowEditor');
    showToast(t('inspector.binding.boundToast', { label: stepLabel(selectedStep) }), {
      action: undoToastAction(t('inspector.undo'), () => store.undoStep(step), showToast),
    });
  };

  const connect = (edge: SuggestedEdge) => {
    if (readOnly) return;
    const connected = connectSuggested(store, catalog, edge);
    if (connected.ok) {
      const step = store.latestStep('flowEditor');
      showToast(t('inspector.suggested.connected'), {
        action: undoToastAction(t('inspector.undo'), () => store.undoStep(step), showToast),
      });
    } else {
      showToast(t('inspector.suggested.failed', { reason: rejectionReason(connected.error) }), {
        tone: 'warning',
      });
    }
  };

  return (
    <div className="flex flex-col gap-4 border-t border-border p-4">
      {binding !== undefined ? (
        <div className="flex flex-col gap-2">
          <p className="flex items-start gap-2 text-sm text-foreground">
            <Link2 aria-hidden="true" size={16} className="mt-0.5 shrink-0" />
            <span>{t('inspector.binding.bound', { label: stepLabel(binding.elementId) })}</span>
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => onShowInBoard(binding.elementId)}>
              {t('inspector.binding.showInBoard')}
            </Button>
            {!readOnly && (
              <Button variant="ghost" size="sm" onClick={() => unbind(binding.elementId)}>
                {t('inspector.binding.unbind')}
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">{t('inspector.binding.unbound')}</p>
          {board.unboundSteps.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('inspector.binding.noSteps')}</p>
          ) : (
            !readOnly && (
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <Field
                    id={`${idPrefix}-bind-step`}
                    label={t('inspector.binding.step')}
                    {...(bindError !== undefined && { error: bindError })}
                  >
                    {(fieldProps) => (
                      <Select
                        {...fieldProps}
                        value={selectedStep}
                        onChange={setStepId}
                        options={[
                          { value: '', label: t('inspector.binding.stepPlaceholder'), disabled: true },
                          ...board.unboundSteps.map((step) => ({ value: step.id, label: step.label })),
                        ]}
                      />
                    )}
                  </Field>
                </div>
                <Button
                  variant="secondary"
                  size="md"
                  aria-disabled={selectedStep === '' || undefined}
                  onClick={bind}
                >
                  {t('inspector.binding.bind')}
                </Button>
              </div>
            )
          )}
        </div>
      )}
      {suggestions.length > 0 && (
        <ul className="flex flex-col gap-2">
          {suggestions.map((edge) => {
            const follows = edge.target.nodeId === nodeId;
            const label = stepLabel(follows ? edge.fromElementId : edge.toElementId);
            return (
              <li
                key={`${edge.source.nodeId}:${edge.source.port}->${edge.target.nodeId}:${edge.target.port}`}
                className="flex flex-wrap items-center justify-between gap-2 text-sm text-foreground"
              >
                <span>
                  {follows
                    ? t('inspector.suggested.follows', { label })
                    : t('inspector.suggested.precedes', { label })}
                </span>
                {!readOnly && (
                  <Button variant="secondary" size="sm" onClick={() => connect(edge)}>
                    {t('inspector.suggested.connect')}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex flex-wrap justify-between gap-2">
        <Button
          variant="ghost"
          size="sm"
          icon={<Cable aria-hidden="true" size={16} />}
          onClick={() => onOpenConnections(nodeId)}
        >
          {t('inspector.connections')}
        </Button>
        {!readOnly && (
          <button
            type="button"
            onClick={() => onDeleteNode(nodeId)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-danger transition-[scale,background-color] duration-150 ease-out hover:bg-danger-tint active:scale-[0.97]"
          >
            <Trash2 aria-hidden="true" size={16} />
            {t('inspector.deleteNode')}
          </button>
        )}
      </div>
    </div>
  );
}
