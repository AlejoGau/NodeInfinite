import {
  err,
  getJsonAtPath,
  setJsonAtPath,
  type CatalogIndex,
  type CatalogNodeType,
  type DiagnosticFix,
  type FlowDiagnostic,
  type FlowNode,
  type JsonValue,
  type ParameterPath,
} from '@nodeinfinite/contracts';
import type { FlowValidationResult, ScopeNode } from '@nodeinfinite/flow-rules';
import { useMemo, useState } from 'react';

import { useToast } from '../../../components/ui/toast';
import { undoToastAction } from '../../../components/ui/undo-toast-action';
import { t } from '../../../i18n/t';
import { applyDiagnosticFix, type FlowStore } from '../../flow-document';
import { FieldRenderer, ParameterFormProvider, type ParameterFormApi } from './fields/FieldRenderer';
import { updateParameter, type PortChangeOutcome } from './inspector-commands';
import type { ChipNodeLookup } from './ReferenceChips';
import { describeFields, pathKeyOf } from './schema-form-model';

export type ParametersTabProps = {
  store: FlowStore;
  catalog: CatalogIndex;
  node: FlowNode;
  nodeType: CatalogNodeType;
  validation: FlowValidationResult;
  scope: readonly ScopeNode[];
  lookupNode: ChipNodeLookup;
  idPrefix: string;
  /** El camino al que llegó el foco desde un problema: su error se muestra enseguida. */
  focusPathKey: string | null;
  readOnly: boolean;
};

/** El aviso de una poda: «Se quitó «Caso 2» y su conexión». */
export function prunedMessage(outcome: PortChangeOutcome): string | null {
  const [first] = outcome.removedPorts;
  if (first === undefined || outcome.prunedEdges === 0) return null;
  if (outcome.removedPorts.length > 1) {
    return t('inspector.pruned.many', { ports: outcome.removedPorts.length, count: outcome.prunedEdges });
  }
  const port = first.label ?? first.name;
  return outcome.prunedEdges === 1
    ? t('inspector.pruned.one', { port })
    : t('inspector.pruned.other', { port, count: outcome.prunedEdges });
}

function groupByPath(diagnostics: readonly FlowDiagnostic[]): ReadonlyMap<string, readonly FlowDiagnostic[]> {
  const byPath = new Map<string, FlowDiagnostic[]>();
  for (const diagnostic of diagnostics) {
    const { target } = diagnostic;
    if (target.kind !== 'node' || target.parameterPath === undefined) continue;
    const key = pathKeyOf(target.parameterPath);
    const list = byPath.get(key);
    if (list === undefined) byPath.set(key, [diagnostic]);
    else list.push(diagnostic);
  }
  return byPath;
}

const NO_DIAGNOSTICS: readonly FlowDiagnostic[] = [];

/** Parámetros: el formulario generado desde el dialecto. «Opciones avanzadas» va plegado en un `<details>`. */
export function ParametersTab({
  store,
  catalog,
  node,
  nodeType,
  validation,
  scope,
  lookupNode,
  idPrefix,
  focusPathKey,
  readOnly,
}: ParametersTabProps) {
  const showToast = useToast();
  const [touched, setTouched] = useState<ReadonlySet<string>>(() => new Set());
  const diagnosticsByPath = useMemo(
    () => groupByPath(validation.byNodeId.get(node.id) ?? NO_DIAGNOSTICS),
    [validation, node.id],
  );
  const descriptors = describeFields(nodeType.parameters, node.parameters);
  const basic = descriptors.filter((descriptor) => !descriptor.advanced);
  const advanced = descriptors.filter((descriptor) => descriptor.advanced);

  const commitAt = (path: ParameterPath, value: JsonValue | undefined) => {
    const [name, ...rest] = path;
    const current = store.getNode(node.id) ?? node;
    if (typeof name !== 'string') return err({ code: 'INVALID_NODE' as const });
    const existing = Object.hasOwn(current.parameters, name) ? current.parameters[name] : undefined;
    const next =
      rest.length === 0
        ? value
        : setJsonAtPath(existing ?? (typeof rest[0] === 'number' ? [] : {}), rest, value);
    const written = updateParameter(store, catalog, node.id, name, next);
    if (written.ok) {
      const message = prunedMessage(written.value);
      if (message !== null) {
        const step = store.latestStep('flowEditor');
        showToast(message, {
          action: undoToastAction(t('inspector.undo'), () => store.undoStep(step), showToast),
        });
      }
    }
    return written;
  };

  const form: ParameterFormApi = {
    nodeId: node.id,
    nodeLabel: node.label,
    idPrefix,
    readOnly,
    rootSchema: nodeType.parameters,
    parameters: node.parameters,
    scope,
    lookupNode,
    isRevealed: (pathKey) => touched.has(pathKey) || pathKey === focusPathKey,
    reveal: (pathKey) => {
      if (touched.has(pathKey)) return;
      setTouched((current) => new Set(current).add(pathKey));
    },
    diagnosticsAt: (pathKey) => diagnosticsByPath.get(pathKey) ?? NO_DIAGNOSTICS,
    commitAt,
    applyFix: (fix: DiagnosticFix) => {
      applyDiagnosticFix(store, fix, 'flowEditor');
    },
  };

  const renderField = (descriptor: (typeof descriptors)[number]) => (
    <FieldRenderer
      key={descriptor.pathKey}
      descriptor={descriptor}
      value={getJsonAtPath(node.parameters, descriptor.path)}
    />
  );

  if (descriptors.length === 0) {
    return <p className="p-4 text-sm text-muted-foreground">{t('inspector.parameters.empty')}</p>;
  }
  return (
    <ParameterFormProvider value={form}>
      <div className="flex flex-col gap-5 p-4">
        {basic.map(renderField)}
        {advanced.length > 0 && (
          <details className="group rounded-lg border border-border">
            <summary className="cursor-pointer px-3 py-2 text-sm font-semibold text-foreground">
              {t('inspector.parameters.advanced')}
            </summary>
            <div className="flex flex-col gap-5 border-t border-border p-3">{advanced.map(renderField)}</div>
          </details>
        )}
      </div>
    </ParameterFormProvider>
  );
}
