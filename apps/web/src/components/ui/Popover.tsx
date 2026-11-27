import { useCallback, useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';

import { getFocusableElements, restoreFocus } from './Dialog';

export type PopoverPlacement = 'bottom-start' | 'top-start' | 'right-start';

export type PopoverProps = {
  anchorRef: RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  placement: PopoverPlacement;
  /** id del título del contenido, para el nombre accesible. */
  labelledBy?: string;
  children: ReactNode;
};

const GAP = 8;
const VIEWPORT_MARGIN = 8;

/** Ubica el popover junto a su ancla escribiendo el estilo en el DOM: no pasa por el estado de React. */
function placePopover(element: HTMLElement, anchor: HTMLElement, placement: PopoverPlacement): void {
  const rect = anchor.getBoundingClientRect();
  const maxLeft = Math.max(VIEWPORT_MARGIN, window.innerWidth - element.offsetWidth - VIEWPORT_MARGIN);
  const style = element.style;
  style.top = '';
  style.bottom = '';
  if (placement === 'right-start') {
    style.top = `${rect.top}px`;
    style.left = `${Math.min(rect.right + GAP, maxLeft)}px`;
    return;
  }
  style.left = `${Math.min(Math.max(rect.left, VIEWPORT_MARGIN), maxLeft)}px`;
  if (placement === 'top-start') style.bottom = `${window.innerHeight - rect.top + GAP}px`;
  else style.top = `${rect.bottom + GAP}px`;
}

/**
 * Contenido flotante anclado a un botón (no modal). `Esc` y un clic afuera lo cierran; al cerrarse, si el foco estaba
 * adentro, vuelve al ancla.
 */
export function Popover(props: PopoverProps) {
  if (!props.open) return null;
  return createPortal(<PopoverPanel {...props} />, document.body);
}

function PopoverPanel({ anchorRef, onClose, placement, labelledBy, children }: PopoverProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);

  const setPanel = useCallback(
    (element: HTMLDivElement | null) => {
      panelRef.current = element;
      const anchor = anchorRef.current;
      if (element && anchor) placePopover(element, anchor, placement);
    },
    [anchorRef, placement],
  );

  useEffect(() => {
    const panel = panelRef.current;
    const anchor = anchorRef.current;
    if (panel) (getFocusableElements(panel)[0] ?? panel).focus();
    return () => {
      const active = document.activeElement;
      if (active === null || active === document.body || (panel?.contains(active) ?? false)) {
        restoreFocus(anchor);
      }
    };
  }, [anchorRef]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent | MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (panelRef.current?.contains(target) || anchorRef.current?.contains(target)) return;
      onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onClose();
      restoreFocus(anchorRef.current);
    };
    const reposition = () => {
      const panel = panelRef.current;
      const anchor = anchorRef.current;
      if (panel && anchor) placePopover(panel, anchor, placement);
    };
    document.addEventListener('mousedown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [anchorRef, onClose, placement]);

  return (
    <div
      ref={setPanel}
      role="dialog"
      aria-labelledby={labelledBy}
      tabIndex={-1}
      className="nf-enter fixed z-(--z-index-overlay) max-w-[min(360px,calc(100vw-16px))] rounded-xl border border-border bg-surface p-4 text-foreground shadow-overlay"
    >
      {children}
    </div>
  );
}
