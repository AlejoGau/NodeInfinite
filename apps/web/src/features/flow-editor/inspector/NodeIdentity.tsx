import type { CatalogNodeType, FlowNode } from '@nodeinfinite/contracts';
import { renderBusinessSummary } from '@nodeinfinite/flow-rules';
import { describeTemplate, parseTemplate } from '@nodeinfinite/expressions';
import { X } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { IconButton } from '../../../components/ui/IconButton';
import { TextInput } from '../../../components/ui/TextInput';
import { useAnnounce } from '../../../components/ui/toast';
import { nodeCategoryLabels } from '../../../i18n/es';
import { t } from '../../../i18n/t';
import type { FlowSnapshot, FlowStore } from '../../flow-document';
import { CategoryTile } from '../../node-catalog';
import { KeyEditor } from './KeyEditor';
import { ReferenceChip, type ChipNodeLookup } from './ReferenceChips';

export type NodeIdentityProps = {
  store: FlowStore;
  snapshot: FlowSnapshot;
  node: FlowNode;
  nodeType: CatalogNodeType | undefined;
  lookupNode: ChipNodeLookup;
  idPrefix: string;
  readOnly: boolean;
  onClose: () => void;
};

/** Marca de una expresión dentro del resumen: el texto la deja pasar y después se cambia por su chip. */
const MARK = String.fromCharCode(0xe000);
const MARK_PATTERN = new RegExp(`${MARK}([0-9]+)${MARK}`);

/**
 * El resumen de negocio con cada expresión como chip. renderBusinessSummary describe cada plantilla con una marca
 * numerada; acá se parte el texto por las marcas (una marca cortada por el límite de largo se descarta).
 */
function SummaryWithChips({
  nodeType,
  node,
  lookupNode,
}: {
  nodeType: CatalogNodeType;
  node: FlowNode;
  lookupNode: ChipNodeLookup;
}) {
  const templates: string[] = [];
  const text = renderBusinessSummary(nodeType, node, (template) => {
    templates.push(template);
    return `${MARK}${templates.length - 1}${MARK}`;
  });
  const pieces = text.split(MARK_PATTERN);
  const content: ReactNode[] = pieces.map((piece, index) => {
    if (index % 2 === 0) return piece.replaceAll(MARK, '');
    const template = templates[Number(piece)] ?? '';
    const parts = describeTemplate(parseTemplate(template)).filter((part) => part.kind !== 'text');
    return (
      <span key={index} className="inline-flex flex-wrap gap-1 align-middle">
        {parts.map((part, partIndex) => (
          <ReferenceChip key={partIndex} part={part} lookupNode={lookupNode} />
        ))}
      </span>
    );
  });
  return <p className="text-sm leading-relaxed text-foreground">{content}</p>;
}

/** Encabezado del inspector: label editable, tipo y categoría, resumen de negocio y clave. */
export function NodeIdentity({ store, snapshot, node, nodeType, lookupNode, idPrefix, readOnly, onClose }: NodeIdentityProps) {
  const [labelDraft, setLabelDraft] = useState<string | null>(null);
  const [labelError, setLabelError] = useState(false);
  const announce = useAnnounce();
  const errorId = `${idPrefix}-label-error`;

  const changeLabel = (next: string) => {
    setLabelDraft(next);
    setLabelError(false);
    if (next.trim() !== '') store.setNodeLabel(node.id, next);
  };
  const leaveLabel = () => {
    if (labelDraft !== null && labelDraft.trim() === '') {
      setLabelError(true);
      announce(t('inspector.nodeNameEmpty'));
    }
    setLabelDraft(null);
  };

  return (
    <header className="flex flex-col gap-3 border-b border-border p-4">
      <div className="flex items-start gap-2">
        {nodeType !== undefined && (
          <span className="pt-1.5">
            <CategoryTile category={nodeType.category} icon={nodeType.display.icon} size="md" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <TextInput
            aria-label={t('inspector.nodeName')}
            value={labelDraft ?? node.label}
            onChange={changeLabel}
            onBlur={leaveLabel}
            readOnly={readOnly}
            aria-invalid={labelError || undefined}
            aria-describedby={labelError ? errorId : undefined}
            className="border-transparent text-base font-semibold shadow-none hover:border-control-border"
          />
          {labelError && (
            <p id={errorId} className="mt-1 text-sm text-danger">
              {t('inspector.nodeNameEmpty')}
            </p>
          )}
        </div>
        <IconButton label={t('inspector.close')} icon={<X size={18} />} size="md" onClick={onClose} />
      </div>
      {nodeType !== undefined ? (
        <>
          <p className="text-sm text-muted-foreground">
            {t('inspector.typeLine', {
              type: nodeType.display.name,
              category: nodeCategoryLabels[nodeType.category],
            })}
          </p>
          <SummaryWithChips nodeType={nodeType} node={node} lookupNode={lookupNode} />
        </>
      ) : (
        <p className="text-sm text-danger">{t('inspector.unknownType', { type: node.type })}</p>
      )}
      <KeyEditor store={store} snapshot={snapshot} node={node} idPrefix={idPrefix} readOnly={readOnly} />
    </header>
  );
}
