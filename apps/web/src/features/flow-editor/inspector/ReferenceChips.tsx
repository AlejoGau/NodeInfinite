import type { NodeCategory } from '@nodeinfinite/contracts';
import { describeTemplate, parseTemplate, type DescribedPart, type NodeReference } from '@nodeinfinite/expressions';
import { CircleX } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';

import { t } from '../../../i18n/t';
import { CategoryTile } from '../../node-catalog';
import { describeReference } from './expression-editing';

/** Lo que un chip muestra del nodo al que apunta una referencia. */
export type ChipNode = { readonly label: string; readonly category?: NodeCategory; readonly icon?: string };
export type ChipNodeLookup = (key: string) => ChipNode | undefined;

/** «Email · de «Recibir turno»», «Datos de «X»», «Estado de «X»». */
export function referenceChipText(reference: NodeReference, nodeLabel: string): string {
  const described = describeReference(reference);
  if (described.kind === 'status') return t('inspector.chip.status', { node: nodeLabel });
  if (described.kind === 'output') return t('inspector.chip.output', { node: nodeLabel });
  return t('inspector.chip.field', { field: described.field, node: nodeLabel });
}

const CHIP = 'inline-flex max-w-full items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium';

/** Un chip de una parte de una plantilla. Las partes de texto no tienen chip. */
export function ReferenceChip({ part, lookupNode }: { part: DescribedPart; lookupNode: ChipNodeLookup }): ReactNode {
  if (part.kind === 'text') return null;
  if (part.kind === 'invalid') {
    return (
      <span className={`${CHIP} bg-danger-tint text-danger`}>
        <CircleX aria-hidden="true" size={14} className="shrink-0" />
        <span className="truncate">{t('inspector.chip.invalid')}</span>
      </span>
    );
  }
  if (part.kind === 'expression') {
    const unknown = part.references.find((reference) => lookupNode(reference.key) === undefined);
    if (unknown !== undefined) return <UnknownNodeChip nodeKey={unknown.key} />;
    return (
      <span className={`${CHIP} bg-surface-muted font-mono text-foreground`}>
        <span className="truncate">{part.source}</span>
      </span>
    );
  }
  const node = lookupNode(part.reference.key);
  if (node === undefined) return <UnknownNodeChip nodeKey={part.reference.key} />;
  return (
    <span className={`${CHIP} border border-border bg-surface text-foreground`} title={part.source}>
      {node.category !== undefined && (
        <CategoryTile category={node.category} size="xs" {...(node.icon !== undefined && { icon: node.icon })} />
      )}
      <span className="truncate">{referenceChipText(part.reference, node.label)}</span>
    </span>
  );
}

function UnknownNodeChip({ nodeKey }: { nodeKey: string }) {
  return (
    <span className={`${CHIP} bg-danger-tint text-danger`}>
      <CircleX aria-hidden="true" size={14} className="shrink-0" />
      <span className="truncate">{t('inspector.chip.unknownNode', { key: nodeKey })}</span>
    </span>
  );
}

/** Los chips de una plantilla (debajo del editor de expresiones), de describeTemplate. */
export function ReferenceChips({
  template,
  lookupNode,
  label,
}: {
  template: string;
  lookupNode: ChipNodeLookup;
  label: string;
}) {
  const parts = useMemo(
    () => describeTemplate(parseTemplate(template)).filter((part) => part.kind !== 'text'),
    [template],
  );
  if (parts.length === 0) return null;
  return (
    <ul aria-label={label} className="flex flex-wrap gap-1.5">
      {parts.map((part, index) => (
        <li key={index} className="max-w-full">
          <ReferenceChip part={part} lookupNode={lookupNode} />
        </li>
      ))}
    </ul>
  );
}
