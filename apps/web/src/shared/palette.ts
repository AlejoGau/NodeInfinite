/**
 * Paleta categórica (docs/11-diseno-ui-ux.md#color). Cada tono tiene una versión suave (fondo)
 * y una fuerte (ícono o texto) con contraste medido. Las clases van escritas completas para que
 * Tailwind las encuentre.
 */
export const HUES = ['teal', 'sky', 'violet', 'pink', 'amber', 'emerald', 'rose', 'indigo', 'orange', 'slate'] as const;
export type Hue = (typeof HUES)[number];

/** Clases para la interfaz: cambian con el tema claro u oscuro. */
export const hueClasses: Record<Hue, { tile: string; text: string; solid: string; border: string }> = {
  teal: { tile: 'bg-hue-teal-soft text-hue-teal-strong', text: 'text-hue-teal-strong', solid: 'bg-hue-teal-strong', border: 'border-hue-teal-strong' },
  sky: { tile: 'bg-hue-sky-soft text-hue-sky-strong', text: 'text-hue-sky-strong', solid: 'bg-hue-sky-strong', border: 'border-hue-sky-strong' },
  violet: { tile: 'bg-hue-violet-soft text-hue-violet-strong', text: 'text-hue-violet-strong', solid: 'bg-hue-violet-strong', border: 'border-hue-violet-strong' },
  pink: { tile: 'bg-hue-pink-soft text-hue-pink-strong', text: 'text-hue-pink-strong', solid: 'bg-hue-pink-strong', border: 'border-hue-pink-strong' },
  amber: { tile: 'bg-hue-amber-soft text-hue-amber-strong', text: 'text-hue-amber-strong', solid: 'bg-hue-amber-strong', border: 'border-hue-amber-strong' },
  emerald: { tile: 'bg-hue-emerald-soft text-hue-emerald-strong', text: 'text-hue-emerald-strong', solid: 'bg-hue-emerald-strong', border: 'border-hue-emerald-strong' },
  rose: { tile: 'bg-hue-rose-soft text-hue-rose-strong', text: 'text-hue-rose-strong', solid: 'bg-hue-rose-strong', border: 'border-hue-rose-strong' },
  indigo: { tile: 'bg-hue-indigo-soft text-hue-indigo-strong', text: 'text-hue-indigo-strong', solid: 'bg-hue-indigo-strong', border: 'border-hue-indigo-strong' },
  orange: { tile: 'bg-hue-orange-soft text-hue-orange-strong', text: 'text-hue-orange-strong', solid: 'bg-hue-orange-strong', border: 'border-hue-orange-strong' },
  slate: { tile: 'bg-hue-slate-soft text-hue-slate-strong', text: 'text-hue-slate-strong', solid: 'bg-hue-slate-strong', border: 'border-hue-slate-strong' },
};

/** Variables para el tablero, que es siempre claro: no cambian con el tema. */
export function canvasHue(hue: Hue): { soft: string; strong: string } {
  return { soft: `var(--palette-${hue}-100)`, strong: `var(--palette-${hue}-700)` };
}

/** Un tono estable para cualquier texto o id: el mismo proceso siempre tiene el mismo color. */
export function hueFor(key: string, from: readonly Hue[] = HUES): Hue {
  let hash = 0;
  for (let index = 0; index < key.length; index++) {
    hash = (hash * 31 + key.charCodeAt(index)) | 0;
  }
  return from[Math.abs(hash) % from.length] ?? 'teal';
}

/** Tonos para secuencias (pasos numerados): se recorren en orden. */
export const SEQUENCE_HUES: readonly Hue[] = ['teal', 'sky', 'violet', 'pink', 'amber', 'emerald'];

/**
 * Tonos de los procesos: el marco del tablero y el selector de proceso de la vista técnica usan el mismo
 * (`hueFor(processId, PROCESS_HUES)`), así un proceso se reconoce por su color en las dos vistas.
 */
export const PROCESS_HUES: readonly Hue[] = ['teal', 'sky', 'violet', 'pink', 'amber', 'emerald', 'indigo', 'orange'];
