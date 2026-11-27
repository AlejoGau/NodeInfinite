import type { BoardElement } from '@nodeinfinite/contracts';

import type { StarterPriority } from '../../i18n/es';

/** Qué eligió la persona ante la oferta de arranque. 'dismissed': la cerró sin elegir (Esc, la cruz o el fondo). */
export type StarterChoice = 'example' | 'assistant' | 'scratch' | 'dismissed';

/** Qué pasó con el ejemplo después de agregarlo. Deshacer el agregado cuenta como borrarlo. */
export type TemplateOutcome = 'untouched' | 'edited' | 'deleted';

/**
 * Punto de extensión para la medición prevista en el roadmap (docs/10-roadmap.md, punto 2): cuántos eligen el
 * ejemplo, cuántos lo editan y cuántos lo borran. La app no envía estos eventos a ningún lado: quien quiera medir
 * pasa un listener a HomeScreen (`onStarterTemplateEvent`). Cada resultado se informa como mucho una vez por sesión.
 */
export type StarterTemplateEvent =
  | { readonly type: 'choice'; readonly choice: StarterChoice; readonly priority: StarterPriority }
  | {
      readonly type: 'outcome';
      readonly outcome: Exclude<TemplateOutcome, 'untouched'>;
      readonly priority: StarterPriority;
    };

export type StarterTemplateListener = (event: StarterTemplateEvent) => void;

/** Cómo quedó el ejemplo recién agregado: el marco y sus pasos, tal como los guardó el tablero. */
export type TemplateBaseline = {
  readonly frameId: string;
  readonly elements: ReadonlyMap<string, string>;
};

export function captureTemplateBaseline(
  frameId: string,
  templateIds: ReadonlySet<string>,
  elements: readonly BoardElement[],
): TemplateBaseline {
  return {
    frameId,
    elements: new Map(
      elements.filter((element) => templateIds.has(element.id)).map((element) => [element.id, JSON.stringify(element)]),
    ),
  };
}

function belongsTo(element: BoardElement, frameId: string): boolean {
  return 'frameId' in element && element.frameId === frameId;
}

/**
 * Compara el ejemplo con el tablero actual. Borrado: ya no está su marco. Editado: cambió, se movió o se borró alguno
 * de sus elementos, o se agregó uno dentro del marco. Las flechas no se miran: con los pasos alcanza para medir.
 */
export function classifyTemplateOutcome(
  baseline: TemplateBaseline,
  elements: readonly BoardElement[],
): TemplateOutcome {
  const current = new Map(elements.map((element) => [element.id, element]));
  if (!current.has(baseline.frameId)) return 'deleted';
  for (const [id, saved] of baseline.elements) {
    const element = current.get(id);
    if (element === undefined || JSON.stringify(element) !== saved) return 'edited';
  }
  const added = elements.some(
    (element) => !baseline.elements.has(element.id) && belongsTo(element, baseline.frameId),
  );
  return added ? 'edited' : 'untouched';
}
