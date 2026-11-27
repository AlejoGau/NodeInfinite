/** Tramo de la plantilla completa, en unidades UTF-16. `end` es exclusivo. */
export type Span = { readonly start: number; readonly end: number };

export function spanOf(start: number, end: number): Span {
  return { start, end };
}

/** Tramo que va desde el comienzo de `first` hasta el final de `last`. */
export function spanFrom(first: Span, last: Span): Span {
  return { start: first.start, end: last.end };
}

export function compareSpans(a: Span, b: Span): number {
  return a.start - b.start || a.end - b.end;
}
