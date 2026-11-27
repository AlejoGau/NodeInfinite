import { BaseEdge, EdgeLabelRenderer, getBezierPath, type EdgeProps } from '@xyflow/react';
import { memo } from 'react';

import { cx } from '../../../shared/dom';
import type { FlowCanvasEdge } from './flow-canvas-adapter';

/** Conexión curva con flecha; con la etiqueta del puerto si el origen tiene varias salidas (docs/12 §10.2). */
export const FlowEdge = memo(function FlowEdge({
  id,
  data,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
}: EdgeProps<FlowCanvasEdge>) {
  const [path, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
  });
  const tone = data?.tone ?? 'normal';
  const portLabel = data?.portLabel ?? null;

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        className={cx(tone === 'error' && 'nf-edge-error', tone === 'ghost' && 'nf-edge-ghost')}
        {...(markerEnd !== undefined ? { markerEnd } : {})}
      />
      {portLabel !== null && (
        <EdgeLabelRenderer>
          <span
            aria-hidden="true"
            className="nf-edge-label nodrag nopan pointer-events-none absolute rounded-md border border-border bg-surface px-1.5 py-0.5 text-xs font-medium text-muted-foreground"
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
          >
            {portLabel}
          </span>
        </EdgeLabelRenderer>
      )}
    </>
  );
});
