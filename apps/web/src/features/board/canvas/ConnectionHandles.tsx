import { ELEMENT_SIDES, type ElementSide } from '@nodeinfinite/contracts';
import { Handle, Position } from '@xyflow/react';

const POSITIONS: Record<ElementSide, Position> = {
  top: Position.Top,
  right: Position.Right,
  bottom: Position.Bottom,
  left: Position.Left,
};

/**
 * Un punto de conexión por lado. Todos son de tipo "source" y el lienzo usa conexión libre,
 * así una flecha puede salir y llegar por cualquier lado, como en una pizarra.
 */
export function ConnectionHandles() {
  return (
    <>
      {ELEMENT_SIDES.map((side) => (
        <Handle key={side} id={side} type="source" position={POSITIONS[side]} className="nf-handle" />
      ))}
    </>
  );
}
