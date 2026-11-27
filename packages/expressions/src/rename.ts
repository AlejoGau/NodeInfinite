import { isIdentifierName, quoteStringLiteral } from './lexer';
import { collectExpressionReferences, NODES_ROOT, type NodeReference } from './references';
import { spanOf, type Span } from './span';
import { parseTemplate } from './template';

type Edit = { readonly span: Span; readonly text: string };

/**
 * El renombre no depende de los límites de largo: una plantilla demasiado larga sigue siendo un error, pero
 * igual tiene que quedar con la clave nueva. La profundidad sí se mantiene (protege la pila).
 */
const RENAME_LIMITS = {
  maxTemplateLength: Number.MAX_SAFE_INTEGER,
  maxInterpolations: Number.MAX_SAFE_INTEGER,
};

function editFor(source: string, reference: NodeReference, toKey: string): Edit {
  if (reference.keyNotation === 'bracket') {
    const quote = source[reference.keySpan.start - 1] === "'" ? "'" : '"';
    return { span: reference.keySpan, text: quoteStringLiteral(toKey, quote).slice(1, -1) };
  }
  if (isIdentifierName(toKey)) return { span: reference.keySpan, text: toKey };
  // `nodes.vieja` → `nodes["otra-clave"]`: se reemplaza desde después de `nodes`, punto incluido.
  const afterRoot = reference.span.start + NODES_ROOT.length;
  return { span: spanOf(afterRoot, reference.keySpan.end), text: `[${quoteStringLiteral(toKey)}]` };
}

/** Renombra solo el tramo de la clave en las interpolaciones que parsean; el resto del texto queda igual.
 *  No toca `recibir_turno_2` al renombrar `recibir_turno`, ni textos entre comillas, ni texto fuera de {{ }}. */
export function renameNodeKey(
  source: string,
  fromKey: string,
  toKey: string,
): { readonly source: string; readonly replacements: number; readonly skippedInterpolations: number } {
  const parsed = parseTemplate(source, RENAME_LIMITS);
  const edits: Edit[] = [];
  let skippedInterpolations = 0;
  for (const part of parsed.parts) {
    if (part.kind !== 'interpolation') continue;
    if (part.expression === null) {
      skippedInterpolations++;
      continue;
    }
    for (const reference of collectExpressionReferences(part.expression)) {
      if (reference.key === fromKey) edits.push(editFor(source, reference, toKey));
    }
  }
  return { source: applyEdits(source, edits), replacements: edits.length, skippedInterpolations };
}

/** Los tramos no se pisan: cada uno es la clave de una referencia distinta. */
function applyEdits(source: string, edits: readonly Edit[]): string {
  let result = '';
  let cursor = 0;
  for (const edit of [...edits].sort((a, b) => a.span.start - b.span.start)) {
    result += source.slice(cursor, edit.span.start) + edit.text;
    cursor = edit.span.end;
  }
  return result + source.slice(cursor);
}
