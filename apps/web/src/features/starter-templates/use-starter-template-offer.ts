import type { BoardElement, BusinessProfile } from '@nodeinfinite/contracts';
import { useEffect, useEffectEvent, useMemo, useState } from 'react';

import { readString, writeString } from '../../shared/local-storage';
import { starterTemplateFor, type StarterTemplate } from './starter-templates';
import {
  captureTemplateBaseline,
  classifyTemplateOutcome,
  type StarterChoice,
  type StarterTemplateListener,
  type TemplateBaseline,
  type TemplateOutcome,
} from './template-outcome';

/** Se anota al mostrar la oferta, o al encontrar el tablero con elementos: así se ofrece una sola vez. */
export const STARTER_OFFER_KEY = 'nodeinfinite.onboarding.starterTemplateOffered';

/** Lo mínimo del tablero que hace falta para seguir el ejemplo (el BoardStore lo cumple). */
export type StarterBoardSource = {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => { readonly elements: readonly BoardElement[] };
};

type Options = {
  profile: Pick<BusinessProfile, 'industry' | 'priority'>;
  board: StarterBoardSource;
  /** El tablero terminó de cargar (con o sin almacenamiento). */
  boardReady: boolean;
  boardEmpty: boolean;
  /** Se está mostrando la vista negocio. */
  visible: boolean;
  onEvent?: StarterTemplateListener | undefined;
};

export type StarterTemplateOffer = {
  template: StarterTemplate | null;
  open: boolean;
  /** Cierra la oferta e informa la elección. El que llama hace lo que corresponde a cada camino. */
  choose: (choice: StarterChoice) => void;
  /** Empieza a seguir el ejemplo recién agregado, para informar si se edita o se borra. */
  trackExample: (frameId: string, elementIds: readonly string[]) => void;
};

/** La oferta de arranque del primer ingreso (docs/10-roadmap.md, punto 2). */
export function useStarterTemplateOffer({
  profile,
  board,
  boardReady,
  boardEmpty,
  visible,
  onEvent,
}: Options): StarterTemplateOffer {
  const template = useMemo(
    () => starterTemplateFor({ industry: profile.industry, priority: profile.priority }),
    [profile.industry, profile.priority],
  );
  const [answered, setAnswered] = useState(() => readString(STARTER_OFFER_KEY) !== null);
  const [baseline, setBaseline] = useState<TemplateBaseline | null>(null);
  const open = template !== null && !answered && boardReady && boardEmpty && visible;

  useEffect(() => {
    if (answered || !boardReady) return;
    if (open || !boardEmpty) writeString(STARTER_OFFER_KEY, 'offered');
  }, [answered, boardReady, boardEmpty, open]);

  const emit: StarterTemplateListener = useEffectEvent((event) => onEvent?.(event));

  useEffect(() => {
    if (baseline === null || template === null) return;
    const reported = new Set<TemplateOutcome>();
    return board.subscribe(() => {
      const outcome = classifyTemplateOutcome(baseline, board.getSnapshot().elements);
      if (outcome === 'untouched' || reported.has(outcome)) return;
      reported.add(outcome);
      emit({ type: 'outcome', outcome, priority: template.priority });
    });
  }, [board, baseline, template]);

  return {
    template,
    open,
    choose: (choice) => {
      setAnswered(true);
      writeString(STARTER_OFFER_KEY, 'offered');
      if (template !== null) onEvent?.({ type: 'choice', choice, priority: template.priority });
    },
    trackExample: (frameId, elementIds) =>
      setBaseline(captureTemplateBaseline(frameId, new Set(elementIds), board.getSnapshot().elements)),
  };
}
