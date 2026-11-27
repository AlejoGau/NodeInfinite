import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { t } from '../../i18n/t';
import { cx, prefersReducedMotion } from '../../shared/dom';
import { newId } from '../../shared/ids';

const AUTO_DISMISS_MS = 5000;
const EXIT_MS = 160;

export type ToastTone = 'info' | 'success' | 'warning';
export type ToastAction = { label: string; onAction: () => void };
/** `secondaryAction` va después de `action`: por ejemplo «Ver en vista técnica» y «Deshacer». */
export type ToastOptions = { action?: ToastAction; secondaryAction?: ToastAction; tone?: ToastTone };
type Toast = {
  id: string;
  message: string;
  tone: ToastTone;
  action?: ToastAction;
  secondaryAction?: ToastAction;
  leaving: boolean;
};
export type ShowToast = (message: string, options?: ToastOptions) => void;
type Announce = (message: string) => void;
type Announcement = { readonly id: string; readonly message: string };

const ToastContext = createContext<ShowToast | null>(null);
const AnnounceContext = createContext<Announce | null>(null);

export function useToast(): ShowToast {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast debe usarse dentro de <ToastProvider>');
  return show;
}

/**
 * Anuncia un mensaje a los lectores de pantalla sin mostrar un aviso. Escribe, visualmente oculto, en la misma región
 * `aria-live` de los avisos: es la única región de la vista (docs/12-vista-tecnica.md §9.6).
 */
export function useAnnounce(): Announce {
  const announce = useContext(AnnounceContext);
  if (!announce) throw new Error('useAnnounce debe usarse dentro de <ToastProvider>');
  return announce;
}

const TONE_ICON: Record<ToastTone, ReactNode> = {
  info: <Info aria-hidden="true" size={18} className="text-toast-action" />,
  success: <CircleCheck aria-hidden="true" size={18} className="text-toast-action" />,
  // El aviso invierte los colores del tema, así que el tono suave queda con buen contraste en los dos.
  warning: <CircleAlert aria-hidden="true" size={18} className="text-hue-amber-soft" />,
};

/**
 * Avisos no bloqueantes, anunciados con cortesía a lectores de pantalla.
 * Se cierran solos a los 5 s (las acciones reversibles ofrecen "Deshacer" en vez de pedir confirmación).
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((current) => current.map((toast) => (toast.id === id ? { ...toast, leaving: true } : toast)));
    window.setTimeout(
      () => setToasts((current) => current.filter((toast) => toast.id !== id)),
      prefersReducedMotion() ? 0 : EXIT_MS,
    );
  }, []);

  const show = useCallback<ShowToast>((message, options = {}) => {
    const toast: Toast = {
      id: newId(),
      message,
      tone: options.tone ?? 'info',
      leaving: false,
      ...(options.action ? { action: options.action } : {}),
      ...(options.secondaryAction ? { secondaryAction: options.secondaryAction } : {}),
    };
    setToasts((current) => [...current.slice(-2), toast]);
  }, []);

  const value = useMemo(() => show, [show]);

  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  // Un id nuevo por anuncio: el mismo texto dos veces se vuelve a leer.
  const announce = useCallback<Announce>((message) => setAnnouncement({ id: newId(), message }), []);

  useEffect(() => {
    if (!announcement) return;
    const timer = window.setTimeout(() => setAnnouncement(null), AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [announcement]);

  return (
    <ToastContext.Provider value={value}>
      <AnnounceContext.Provider value={announce}>
        {children}
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed inset-x-0 bottom-6 z-(--z-index-toast) flex flex-col items-center gap-2 px-4"
        >
          {toasts.map((toast) => (
            <ToastItem key={toast.id} toast={toast} onDismiss={dismiss} />
          ))}
          {announcement && (
            <span key={announcement.id} className="sr-only">
              {announcement.message}
            </span>
          )}
        </div>
      </AnnounceContext.Provider>
    </ToastContext.Provider>
  );
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: string) => void }) {
  useEffect(() => {
    if (toast.leaving) return;
    const timer = window.setTimeout(() => onDismiss(toast.id), AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [toast.id, toast.leaving, onDismiss]);

  return (
    <div
      className={cx(
        'pointer-events-auto flex max-w-md items-center gap-3 rounded-xl bg-foreground py-2 pr-2 pl-3.5 text-sm font-medium text-background shadow-overlay',
        toast.leaving ? 'nf-toast-out' : 'nf-toast-in',
      )}
    >
      {TONE_ICON[toast.tone]}
      <span>{toast.message}</span>
      {[toast.action, toast.secondaryAction].map(
        (action) =>
          action && (
            <button
              key={action.label}
              type="button"
              className="rounded-md px-2 py-1.5 font-semibold text-toast-action underline-offset-2 transition-colors hover:underline"
              onClick={() => {
                action.onAction();
                onDismiss(toast.id);
              }}
            >
              {action.label}
            </button>
          ),
      )}
      <button
        type="button"
        aria-label={t('toast.dismiss')}
        className="inline-flex size-8 items-center justify-center rounded-md opacity-70 transition-opacity hover:opacity-100"
        onClick={() => onDismiss(toast.id)}
      >
        <X aria-hidden="true" size={16} />
      </button>
    </div>
  );
}
