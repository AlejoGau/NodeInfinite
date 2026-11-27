import type { FlowNode, FlowPosition, Geometry } from '@nodeinfinite/contracts';

/** Dónde se ubica un nodo nuevo en el lienzo técnico (docs/12-vista-tecnica.md §9.9). */

export const GRID = 16;
export const NODE_WIDTH = 248;
export const NODE_BASE_HEIGHT = 88;
export const PORT_ROW_HEIGHT = 24;

/** Separación horizontal entre un nodo y el que se agrega después. */
const AFTER_GAP_X = 96;
/** Paso vertical entre salidas y al buscar un lugar libre. */
const ROW_STEP = 128;
const ELEMENT_SCALE = 1.25;
/** Tope de intentos al buscar un lugar libre: con 1 000 nodos como máximo, alcanza de sobra. */
const MAX_ATTEMPTS = 1_100;

export function snapToGrid(point: FlowPosition): FlowPosition {
  return { x: Math.round(point.x / GRID) * GRID, y: Math.round(point.y / GRID) * GRID };
}

/** Dos nodos se superponen si sus cajas (con un margen de una celda) se tocan. */
function overlaps(a: FlowPosition, b: FlowPosition): boolean {
  return Math.abs(a.x - b.x) < NODE_WIDTH + GRID && Math.abs(a.y - b.y) < NODE_BASE_HEIGHT + 2 * GRID;
}

/** Baja de a 128 px hasta encontrar un lugar donde no pise a ningún nodo. */
function firstFreeBelow(start: FlowPosition, nodes: readonly FlowNode[]): FlowPosition {
  let candidate = snapToGrid(start);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const current = candidate;
    if (!nodes.some((node) => overlaps(node.position, current))) return current;
    candidate = { x: current.x, y: current.y + ROW_STEP };
  }
  return candidate;
}

/** A la derecha del origen (x + NODE_WIDTH + 96), con y según el índice de la salida; baja de a 128 px si se superpone. */
export function placeAfter(
  source: FlowNode,
  outputIndex: number,
  outputCount: number,
  nodes: readonly FlowNode[],
): FlowPosition {
  const index = Math.min(Math.max(outputIndex, 0), Math.max(outputCount - 1, 0));
  return firstFreeBelow(
    { x: source.position.x + NODE_WIDTH + AFTER_GAP_X, y: source.position.y + index * ROW_STEP },
    nodes,
  );
}

/** Centrado en `center` (por ejemplo, el centro de la vista), en el primer lugar libre hacia abajo. */
export function placeNear(center: FlowPosition, nodes: readonly FlowNode[]): FlowPosition {
  return firstFreeBelow({ x: center.x - NODE_WIDTH / 2, y: center.y - NODE_BASE_HEIGHT / 2 }, nodes);
}

/** La posición relativa del elemento en su marco × 1,25: el primer armado se parece al tablero. */
export function placeForElement(geometryInFrame: Geometry, nodes: readonly FlowNode[]): FlowPosition {
  return firstFreeBelow(
    { x: geometryInFrame.x * ELEMENT_SCALE, y: geometryInFrame.y * ELEMENT_SCALE },
    nodes,
  );
}
