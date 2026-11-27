import { KNOWN_NODE_ICONS, type KnownNodeIcon, type NodeCategory } from '@nodeinfinite/contracts';
import {
  BadgeCheck,
  Braces,
  CalendarClock,
  GitBranch,
  Globe,
  Hand,
  Hourglass,
  Mail,
  Merge,
  Play,
  Split,
  UserCheck,
  Webhook,
  Workflow,
  Zap,
  type LucideIcon,
} from 'lucide-react';

import { createElement } from 'react';

import { cx } from '../../shared/dom';

/** Ícono y baldosa de cada categoría (docs/12-vista-tecnica.md §9.3). Blanco sobre cada tono ≥ 4,9 : 1. */
export const categoryVisuals: Record<
  NodeCategory,
  { readonly icon: LucideIcon; readonly tileClass: string }
> = {
  trigger: { icon: Zap, tileClass: 'bg-category-trigger text-category-foreground' },
  action: { icon: Play, tileClass: 'bg-category-action text-category-foreground' },
  logic: { icon: GitBranch, tileClass: 'bg-category-logic text-category-foreground' },
  human: { icon: UserCheck, tileClass: 'bg-category-human text-category-foreground' },
  data: { icon: Braces, tileClass: 'bg-category-data text-category-foreground' },
  subprocess: { icon: Workflow, tileClass: 'bg-category-subprocess text-category-foreground' },
};

const knownIcons: Record<KnownNodeIcon, LucideIcon> = {
  hand: Hand,
  webhook: Webhook,
  'calendar-clock': CalendarClock,
  'git-branch': GitBranch,
  split: Split,
  merge: Merge,
  hourglass: Hourglass,
  'user-check': UserCheck,
  'badge-check': BadgeCheck,
  globe: Globe,
  mail: Mail,
  braces: Braces,
};

function isKnownNodeIcon(icon: string): icon is KnownNodeIcon {
  return (KNOWN_NODE_ICONS as readonly string[]).includes(icon);
}

/** El ícono Lucide de un tipo de nodo. Uno desconocido (de una integración nueva) usa el de su categoría. */
export function nodeTypeIcon(icon: string | undefined, category: NodeCategory): LucideIcon {
  return icon !== undefined && isKnownNodeIcon(icon) ? knownIcons[icon] : categoryVisuals[category].icon;
}

export type CategoryTileSize = 'xs' | 'sm' | 'md' | 'lg';

const TILE_SIZES: Record<CategoryTileSize, { readonly box: string; readonly icon: number }> = {
  xs: { box: 'size-4 rounded-sm', icon: 10 },
  sm: { box: 'size-5 rounded', icon: 12 },
  md: { box: 'size-7 rounded-md', icon: 16 },
  lg: { box: 'size-9 rounded-lg', icon: 20 },
};

/** Baldosa de color de la categoría con el ícono del tipo: 16, 20, 28 o 36 px. Decorativa (el texto va al lado). */
export function CategoryTile({
  category,
  icon,
  size,
}: {
  category: NodeCategory;
  icon?: string;
  size: CategoryTileSize;
}) {
  const tile = TILE_SIZES[size];
  // Los íconos son componentes estáticos de Lucide: se eligen de una tabla, no se crean en el render.
  const glyph = createElement(nodeTypeIcon(icon, category), { size: tile.icon, strokeWidth: 2.25 });
  return (
    <span
      aria-hidden="true"
      data-category={category}
      className={cx(
        'inline-flex shrink-0 items-center justify-center',
        tile.box,
        categoryVisuals[category].tileClass,
      )}
    >
      {glyph}
    </span>
  );
}
