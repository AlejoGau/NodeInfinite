import type { CatalogNodeType, FlowNode, ParameterSchema } from '@nodeinfinite/contracts';
import { resolveOutputShape, shapeFields } from '@nodeinfinite/flow-rules';
import { FlaskConical } from 'lucide-react';

import { EmptyState } from '../../../components/ui/EmptyState';
import { t } from '../../../i18n/t';

const MAX_DEPTH = 4;

/** Datos: todavía no hay pruebas; abajo, los campos que se esperan en la salida, como árbol de solo lectura. */
export function DataTab({ node, nodeType }: { node: FlowNode; nodeType: CatalogNodeType }) {
  const shape = resolveOutputShape(nodeType, node);
  const fields = shapeFields(shape, []);
  const isOpen = shape?.type === 'object' && shape.additionalProperties === true;
  return (
    <div className="flex flex-col gap-4 p-4">
      <EmptyState icon={FlaskConical} title={t('inspector.data.emptyTitle')} body={t('inspector.data.emptyBody')} />
      <section aria-labelledby={`${node.id}-expected`} className="flex flex-col gap-2">
        <h3 id={`${node.id}-expected`} className="text-sm font-semibold text-foreground">
          {t('inspector.data.expected')}
        </h3>
        {fields.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('inspector.data.noShape')}</p>
        ) : (
          <ShapeTree shape={shape} path={[]} />
        )}
        {isOpen && fields.length > 0 && <p className="text-sm text-muted-foreground">{t('inspector.data.openShape')}</p>}
      </section>
    </div>
  );
}

function ShapeTree({ shape, path }: { shape: ParameterSchema | undefined; path: readonly (string | number)[] }) {
  const fields = shapeFields(shape, path);
  if (fields.length === 0 || path.length >= MAX_DEPTH) return null;
  return (
    <ul className="flex flex-col gap-1 border-l border-border pl-3">
      {fields.map((field) => {
        const childPath = field.kind === 'list' ? [...path, field.name, 0] : [...path, field.name];
        return (
          <li key={field.name} className="flex flex-col gap-1 text-sm">
            <span className="flex items-baseline gap-2">
              <span className="font-mono text-foreground">{field.name}</span>
              {field.label !== field.name && <span className="text-foreground">{field.label}</span>}
              <span className="text-xs text-muted-foreground">{t(`inspector.shapeKind.${field.kind}`)}</span>
            </span>
            {(field.kind === 'object' || field.kind === 'list') && <ShapeTree shape={shape} path={childPath} />}
          </li>
        );
      })}
    </ul>
  );
}
