import type { CatalogIndex, CatalogNodeType, FlowNode, NodePolicy } from '@nodeinfinite/contracts';
import { effectivePolicy } from '@nodeinfinite/flow-rules';
import { Info } from 'lucide-react';
import { useState } from 'react';

import { Checkbox } from '../../../components/ui/Checkbox';
import { Field } from '../../../components/ui/Field';
import { RadioGroup } from '../../../components/ui/RadioGroup';
import { useToast } from '../../../components/ui/toast';
import { undoToastAction } from '../../../components/ui/undo-toast-action';
import { t } from '../../../i18n/t';
import type { FlowStore } from '../../flow-document';
import { CredentialPlaceholder } from './fields/CredentialPlaceholder';
import { NumberField } from './fields/NumberField';
import { moveNodeTo, updatePolicy } from './inspector-commands';
import { prunedMessage } from './ParametersTab';

export type SettingsTabProps = {
  store: FlowStore;
  catalog: CatalogIndex;
  node: FlowNode;
  nodeType: CatalogNodeType;
  idPrefix: string;
  readOnly: boolean;
};

const DEFAULT_RETRY: NonNullable<NodePolicy['retry']> = {
  maxAttempts: 3,
  backoff: 'fixed',
  initialDelayMs: 1000,
};
const MS_PER_SECOND = 1000;

/** Configuración: reintentos, tiempo máximo, qué hacer si falla, desactivar, posición y credenciales (§10.6). */
export function SettingsTab({ store, catalog, node, nodeType, idPrefix, readOnly }: SettingsTabProps) {
  const showToast = useToast();
  const [saveError, setSaveError] = useState<string | undefined>(undefined);
  const policy = effectivePolicy(nodeType, node);
  const isTrigger = nodeType.category === 'trigger';
  const id = (name: string) => `${idPrefix}-settings-${name}`;

  const writePolicy = (next: NodePolicy): boolean => {
    const written = updatePolicy(store, catalog, node.id, next);
    if (!written.ok) {
      setSaveError(t('inspector.settings.saveFailed'));
      return false;
    }
    setSaveError(undefined);
    const message = prunedMessage(written.value);
    if (message !== null) {
      const step = store.latestStep('flowEditor');
      showToast(message, {
        action: undoToastAction(t('inspector.undo'), () => store.undoStep(step), showToast),
      });
    }
    return true;
  };

  const withoutRetry = (): NodePolicy => ({
    onError: policy.onError,
    ...(policy.timeoutMs !== undefined && { timeoutMs: policy.timeoutMs }),
  });

  return (
    <div className="flex flex-col gap-5 p-4">
      {saveError !== undefined && <p className="text-sm text-danger">{saveError}</p>}
      {isTrigger ? (
        <p className="text-sm text-muted-foreground">{t('inspector.settings.triggerNote')}</p>
      ) : (
        <>
          <div className="flex flex-col gap-3">
            <Checkbox
              id={id('retry')}
              checked={policy.retry !== undefined}
              disabled={readOnly}
              label={t('inspector.settings.retry')}
              onChange={(checked) => {
                writePolicy(checked ? { ...policy, retry: policy.retry ?? DEFAULT_RETRY } : withoutRetry());
              }}
            />
            {policy.retry !== undefined && (
              <RetryFields
                retry={policy.retry}
                idOf={id}
                readOnly={readOnly}
                onChange={(retry) => writePolicy({ ...policy, retry })}
              />
            )}
          </div>
          <SettingsNumber
            id={id('timeout')}
            label={t('inspector.settings.timeout')}
            help={t('inspector.settings.timeoutHelp')}
            value={policy.timeoutMs === undefined ? undefined : policy.timeoutMs / MS_PER_SECOND}
            integer
            min={1}
            max={86_400}
            readOnly={readOnly}
            onCommit={(seconds) => {
              const { timeoutMs: _timeout, ...rest } = policy;
              return writePolicy(
                seconds === undefined ? rest : { ...rest, timeoutMs: seconds * MS_PER_SECOND },
              );
            }}
          />
          <Field id={id('onError')} label={t('inspector.settings.onError')}>
            {(fieldProps) => (
              <RadioGroup
                id={fieldProps.id}
                value={policy.onError}
                onChange={(value) => {
                  if (value === 'fail' || value === 'continue') writePolicy({ ...policy, onError: value });
                }}
                options={[
                  { value: 'fail', label: t('inspector.settings.onErrorFail'), disabled: readOnly },
                  ...(nodeType.supportsErrorPort
                    ? [
                        {
                          value: 'continue',
                          label: t('inspector.settings.onErrorContinue'),
                          disabled: readOnly,
                        },
                      ]
                    : []),
                ]}
              />
            )}
          </Field>
        </>
      )}
      <Checkbox
        id={id('disabled')}
        checked={node.disabled === true}
        disabled={readOnly}
        label={t('inspector.settings.disable')}
        description={t('inspector.settings.disableHelp')}
        onChange={(checked) => {
          store.setDisabled(node.id, checked);
        }}
      />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold text-foreground">
          {t('inspector.settings.position')}
        </legend>
        <div className="grid grid-cols-2 gap-3">
          <SettingsNumber
            id={id('x')}
            label={t('inspector.settings.positionX')}
            value={node.position.x}
            integer={false}
            readOnly={readOnly}
            onCommit={(x) => {
              if (x === undefined) return false;
              moveNodeTo(store, node.id, { x, y: node.position.y });
              return true;
            }}
          />
          <SettingsNumber
            id={id('y')}
            label={t('inspector.settings.positionY')}
            value={node.position.y}
            integer={false}
            readOnly={readOnly}
            onCommit={(y) => {
              if (y === undefined) return false;
              moveNodeTo(store, node.id, { x: node.position.x, y });
              return true;
            }}
          />
        </div>
        <p className="text-sm text-muted-foreground">{t('inspector.settings.positionHelp')}</p>
      </fieldset>
      {nodeType.sideEffects !== 'none' && (
        <p className="flex items-start gap-2 rounded-lg bg-surface-muted p-3 text-sm text-foreground">
          <Info aria-hidden="true" size={16} className="mt-0.5 shrink-0" />
          <span>{t('inspector.settings.sideEffects')}</span>
        </p>
      )}
      {nodeType.credentials.map((credential) => (
        <CredentialPlaceholder
          key={credential.name}
          id={id(`credential-${credential.name}`)}
          credential={credential}
        />
      ))}
    </div>
  );
}

function RetryFields({
  retry,
  idOf,
  readOnly,
  onChange,
}: {
  retry: NonNullable<NodePolicy['retry']>;
  idOf: (name: string) => string;
  readOnly: boolean;
  onChange: (retry: NonNullable<NodePolicy['retry']>) => boolean;
}) {
  return (
    <div className="flex flex-col gap-4 border-l-2 border-border pl-4">
      <SettingsNumber
        id={idOf('attempts')}
        label={t('inspector.settings.attempts')}
        value={retry.maxAttempts}
        integer
        min={1}
        max={10}
        readOnly={readOnly}
        onCommit={(maxAttempts) => maxAttempts !== undefined && onChange({ ...retry, maxAttempts })}
      />
      <Field id={idOf('backoff')} label={t('inspector.settings.backoff')}>
        {(fieldProps) => (
          <RadioGroup
            id={fieldProps.id}
            value={retry.backoff}
            onChange={(backoff) => {
              if (backoff === 'fixed' || backoff === 'exponential') onChange({ ...retry, backoff });
            }}
            options={[
              { value: 'fixed', label: t('inspector.settings.backoffFixed'), disabled: readOnly },
              { value: 'exponential', label: t('inspector.settings.backoffExponential'), disabled: readOnly },
            ]}
          />
        )}
      </Field>
      <SettingsNumber
        id={idOf('delay')}
        label={t('inspector.settings.initialDelay')}
        value={retry.initialDelayMs / MS_PER_SECOND}
        integer={false}
        min={0.1}
        max={3600}
        readOnly={readOnly}
        onCommit={(seconds) =>
          seconds !== undefined && onChange({ ...retry, initialDelayMs: Math.round(seconds * MS_PER_SECOND) })
        }
      />
    </div>
  );
}

function SettingsNumber({
  id,
  label,
  help,
  value,
  integer,
  min,
  max,
  readOnly,
  onCommit,
}: {
  id: string;
  label: string;
  help?: string;
  value: number | undefined;
  integer: boolean;
  min?: number;
  max?: number;
  readOnly: boolean;
  onCommit: (value: number | undefined) => boolean;
}) {
  const [error, setError] = useState<string | undefined>(undefined);
  return (
    <Field id={id} label={label} help={help} {...(error !== undefined && { error })}>
      {(fieldProps) => (
        <NumberField
          fieldProps={fieldProps}
          value={value}
          integer={integer}
          {...(min !== undefined && { min })}
          {...(max !== undefined && { max })}
          readOnly={readOnly}
          onCommit={onCommit}
          onLocalError={setError}
        />
      )}
    </Field>
  );
}
