import { STICKY_COLORS, type BoardElement } from '@nodeinfinite/contracts';
import { NodeToolbar, Position } from '@xyflow/react';
import { Pencil, Spline, Trash2, WandSparkles, Workflow, Zap } from 'lucide-react';
import { useRef } from 'react';

import { IconButton } from '../../../components/ui/IconButton';
import { stickyColorLabels } from '../../../i18n/es';
import { t } from '../../../i18n/t';
import { cx } from '../../../shared/dom';
import type { StepBadgeInfo } from '../conversion';
import { AutomationRequestPopover } from './AutomationRequestPopover';
import { useBoardUi } from './board-ui-context';

type ElementToolbarProps = {
  element: BoardElement;
  visible: boolean;
  step?: StepBadgeInfo | null | undefined;
  requestingAutomation?: boolean | undefined;
};

/** Acciones del elemento seleccionado. También son la alternativa a arrastrar (WCAG 2.5.7). */
export function ElementToolbar({
  element,
  visible,
  step,
  requestingAutomation = false,
}: ElementToolbarProps) {
  const ui = useBoardUi();
  const { id } = element;

  return (
    <NodeToolbar isVisible={visible} position={Position.Top} offset={12}>
      <div
        role="toolbar"
        aria-label={t('board.element.toolbarLabel')}
        className="nf-pop flex items-center gap-1 rounded-xl border border-border bg-surface p-1.5 text-foreground shadow-overlay"
      >
        {element.kind === 'sticky' && (
          <>
            {STICKY_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={t('board.element.colorLabel', { color: stickyColorLabels[color] })}
                aria-pressed={element.color === color}
                title={stickyColorLabels[color]}
                onClick={() => ui.setColor(id, color)}
                className={cx(
                  'size-7 rounded-full border border-control-border transition-transform duration-150 hover:scale-110',
                  element.color === color && 'ring-2 ring-ring ring-offset-2 ring-offset-surface',
                )}
                style={{ background: `var(--sticky-${color})` }}
              />
            ))}
            <span aria-hidden="true" className="mx-1 h-6 w-px bg-border" />
          </>
        )}
        <IconButton
          size="sm"
          label={t('board.element.edit')}
          shortcut="Enter"
          icon={<Pencil size={16} />}
          onClick={() => ui.startEditing(id)}
        />
        {element.kind !== 'frame' && (
          <IconButton
            size="sm"
            label={t('board.element.connect')}
            icon={<Spline size={16} />}
            pressed={ui.connectFromId === id}
            onClick={() => ui.startConnecting(id)}
          />
        )}
        {ui.steps && (
          <StepActions element={element} step={step} requestingAutomation={requestingAutomation} />
        )}
        <IconButton
          size="sm"
          label={t('board.element.delete')}
          shortcut="Supr"
          icon={<Trash2 size={16} />}
          onClick={() => ui.remove(id)}
          className="hover:text-danger"
        />
      </div>
    </NodeToolbar>
  );
}

/**
 * Acciones de automatización (docs/12-vista-tecnica.md §10.13): convertir y pedir, o ver el paso en la vista técnica si
 * ya está vinculado; en un marco, abrir su vista técnica. Fuera de un marco, los botones quedan con aria-disabled (siguen
 * enfocables) y al activarlos explican por qué.
 */
function StepActions({
  element,
  step,
  requestingAutomation,
}: {
  element: BoardElement;
  step: StepBadgeInfo | null | undefined;
  requestingAutomation: boolean;
}) {
  const ui = useBoardUi();
  const requestAnchor = useRef<HTMLSpanElement>(null);
  const steps = ui.steps;
  if (!steps) return null;
  const { id } = element;

  if (element.kind === 'frame') {
    return (
      <>
        <span aria-hidden="true" className="mx-1 h-6 w-px bg-border" />
        <IconButton
          size="sm"
          label={t('conversion.action.openProcessFlow')}
          icon={<Workflow size={16} />}
          onClick={() => steps.openProcessFlow(id)}
        />
      </>
    );
  }

  const bound = step !== null && step !== undefined && step.status !== 'automationRequested';
  const inFrame = element.frameId !== undefined && element.frameId !== null;
  const requested = element.automationRequest !== undefined;

  return (
    <>
      <span aria-hidden="true" className="mx-1 h-6 w-px bg-border" />
      {bound ? (
        <IconButton
          size="sm"
          label={t('conversion.action.showInTechnicalView')}
          icon={<Workflow size={16} />}
          onClick={() => steps.showInTechnicalView(id)}
        />
      ) : (
        <>
          <IconButton
            size="sm"
            label={t('conversion.action.convert')}
            icon={<Zap size={16} />}
            aria-disabled={!inFrame || undefined}
            className={cx(!inFrame && 'opacity-50')}
            onClick={() => (inFrame ? steps.convert(id) : ui.notifyOutsideFrame())}
          />
          <span ref={requestAnchor} className="inline-flex">
            <IconButton
              size="sm"
              label={requested ? t('conversion.action.cancelRequest') : t('conversion.action.request')}
              icon={<WandSparkles size={16} />}
              pressed={requested}
              aria-disabled={!inFrame || undefined}
              aria-expanded={requested ? undefined : requestingAutomation}
              className={cx(!inFrame && 'opacity-50')}
              onClick={() => {
                if (!inFrame) ui.notifyOutsideFrame();
                else if (requested) ui.cancelAutomationRequest(id);
                else steps.requestAutomation(id);
              }}
            />
          </span>
          <AutomationRequestPopover
            anchorRef={requestAnchor}
            open={requestingAutomation && inFrame && !requested}
            onClose={() => steps.closeAutomationRequest()}
            onSubmit={(note) => ui.requestAutomation(id, note)}
          />
        </>
      )}
    </>
  );
}
