import { MAX_ELEMENT_TEXT_LENGTH, MAX_FRAME_TITLE_LENGTH, type BoardElement } from '@nodeinfinite/contracts';
import { NodeResizer, type NodeProps, type NodeTypes } from '@xyflow/react';
import { Workflow } from 'lucide-react';
import { memo, type ReactNode } from 'react';

import { t } from '../../../i18n/t';
import { cx } from '../../../shared/dom';
import { canvasHue, hueFor, PROCESS_HUES } from '../../../shared/palette';
import { useBoardUi } from './board-ui-context';
import { ConnectionHandles } from './ConnectionHandles';
import { EditableText } from './EditableText';
import { ElementToolbar } from './ElementToolbar';
import { FrameCoverageChip } from './FrameCoverageChip';
import { FRAME_DRAG_HANDLE_CLASS, type BoardNode, type BoardNodeData } from './flow-adapter';
import { StepStatusBadge } from './StepStatusBadge';

type ElementShellProps = {
  element: BoardElement;
  data: BoardNodeData;
  selected: boolean;
  dragging: boolean;
  minWidth: number;
  minHeight: number;
  connectable: boolean;
  children: ReactNode;
};

/** Lo común a todos los elementos: redimensionar, barra de acciones y puntos de conexión. */
function ElementShell({
  element,
  data,
  selected,
  dragging,
  minWidth,
  minHeight,
  connectable,
  children,
}: ElementShellProps) {
  const ui = useBoardUi();
  const editing = ui.editingId === element.id;
  const step = data.step;
  return (
    <>
      <NodeResizer
        isVisible={selected && !editing}
        minWidth={minWidth}
        minHeight={minHeight}
        onResizeEnd={(_, params) => ui.resize(element.id, params)}
      />
      <ElementToolbar
        element={element}
        visible={selected && !dragging && !editing}
        step={step}
        requestingAutomation={data.requestingAutomation}
      />
      {children}
      {/* La key remonta la insignia al cambiar de estado: entra con nf-pop. */}
      {step && step.status !== 'documentation' && <StepStatusBadge key={step.status} info={step} />}
      {connectable && <ConnectionHandles />}
    </>
  );
}

function useEditing(id: string) {
  const ui = useBoardUi();
  return {
    editing: ui.editingId === id,
    commit: (text: string) => ui.commitText(id, text),
    done: ui.stopEditing,
  };
}

const StickyNode = memo(function StickyNode({ data, selected, dragging }: NodeProps<BoardNode>) {
  const { element } = data;
  const { editing, commit, done } = useEditing(element.id);
  if (element.kind !== 'sticky') return null;

  return (
    <ElementShell
      element={element}
      data={data}
      selected={selected}
      dragging={dragging}
      minWidth={120}
      minHeight={80}
      connectable
    >
      <div
        className="nf-element nf-sticky nf-pop h-full w-full overflow-hidden rounded-sm p-3 shadow-sticky"
        style={{ background: `var(--sticky-${element.color})` }}
      >
        <EditableText
          value={element.text}
          editing={editing}
          multiline
          maxLength={MAX_ELEMENT_TEXT_LENGTH}
          placeholder={t('board.element.emptyText')}
          ariaLabel={t('board.element.textLabel')}
          className="text-base leading-snug"
          onCommit={commit}
          onDone={done}
        />
      </div>
    </ElementShell>
  );
});

const ShapeNode = memo(function ShapeNode({ data, selected, dragging }: NodeProps<BoardNode>) {
  const { element } = data;
  const { editing, commit, done } = useEditing(element.id);
  if (element.kind !== 'shape') return null;

  const isDiamond = element.variant === 'diamond';
  return (
    <ElementShell
      element={element}
      data={data}
      selected={selected}
      dragging={dragging}
      minWidth={80}
      minHeight={60}
      connectable
    >
      <div
        className={cx(
          'nf-element nf-pop relative flex h-full w-full items-center justify-center text-center',
          element.variant === 'rectangle' &&
            'rounded-md border-2 border-canvas-stroke bg-canvas-surface px-3',
          element.variant === 'ellipse' &&
            'rounded-[50%] border-2 border-canvas-stroke bg-canvas-surface px-6',
          isDiamond && 'px-[22%]',
        )}
      >
        {isDiamond && (
          <svg
            aria-hidden="true"
            className="absolute inset-0 h-full w-full"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            <polygon
              points="50,1.5 98.5,50 50,98.5 1.5,50"
              fill="var(--canvas-surface)"
              stroke="var(--canvas-stroke)"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        )}
        <div className="relative w-full">
          <EditableText
            value={element.text}
            editing={editing}
            multiline
            maxLength={MAX_ELEMENT_TEXT_LENGTH}
            placeholder={t('board.element.emptyText')}
            ariaLabel={t('board.element.textLabel')}
            className="text-center text-base leading-snug"
            onCommit={commit}
            onDone={done}
          />
        </div>
      </div>
    </ElementShell>
  );
});

const TextNode = memo(function TextNode({ data, selected, dragging }: NodeProps<BoardNode>) {
  const { element } = data;
  const { editing, commit, done } = useEditing(element.id);
  if (element.kind !== 'text') return null;

  return (
    <ElementShell
      element={element}
      data={data}
      selected={selected}
      dragging={dragging}
      minWidth={60}
      minHeight={32}
      connectable
    >
      <div className="nf-element nf-pop h-full w-full px-1">
        <EditableText
          value={element.text}
          editing={editing}
          multiline
          maxLength={MAX_ELEMENT_TEXT_LENGTH}
          placeholder={t('board.element.emptyText')}
          ariaLabel={t('board.element.textLabel')}
          className="text-xl leading-snug font-semibold"
          onCommit={commit}
          onDone={done}
        />
      </div>
    </ElementShell>
  );
});

const FrameNode = memo(function FrameNode({ data, selected, dragging }: NodeProps<BoardNode>) {
  const { element } = data;
  const { editing, commit, done } = useEditing(element.id);
  if (element.kind !== 'frame') return null;
  // Cada proceso con su color, siempre el mismo (sale de su id). El tablero es claro: tonos fijos.
  const colors = canvasHue(hueFor(element.id, PROCESS_HUES));

  return (
    <ElementShell
      element={element}
      data={data}
      selected={selected}
      dragging={dragging}
      minWidth={320}
      minHeight={200}
      connectable={false}
    >
      <div
        className="nf-element nf-pop flex h-full w-full flex-col overflow-hidden rounded-xl border-2 bg-canvas-surface/70 shadow-sticky"
        style={{ borderColor: colors.strong }}
      >
        <div
          className={cx(
            FRAME_DRAG_HANDLE_CLASS,
            'flex min-h-12 cursor-grab items-center gap-2 px-3 py-2 active:cursor-grabbing',
          )}
          style={{ background: colors.soft }}
        >
          <span
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-xs font-bold text-canvas-on-accent"
            style={{ background: colors.strong }}
          >
            <Workflow aria-hidden="true" size={12} strokeWidth={2.5} />
            {t('board.frame.badge')}
          </span>
          <div className="min-w-0 flex-1">
            <EditableText
              value={element.title}
              editing={editing}
              multiline={false}
              maxLength={MAX_FRAME_TITLE_LENGTH}
              placeholder={t('board.frame.defaultTitle')}
              ariaLabel={t('board.frame.titleLabel')}
              className="truncate text-base font-bold"
              onCommit={commit}
              onDone={done}
            />
          </div>
          {data.coverage && <FrameCoverageChip coverage={data.coverage} />}
        </div>
        <div className="flex-1" />
      </div>
    </ElementShell>
  );
});

export const boardNodeTypes = {
  sticky: StickyNode,
  shape: ShapeNode,
  text: TextNode,
  frame: FrameNode,
} satisfies NodeTypes;
