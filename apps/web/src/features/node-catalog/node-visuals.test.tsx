// @vitest-environment jsdom
import '../../test/dom-setup';

import { KNOWN_NODE_ICONS, NODE_CATEGORIES } from '@nodeinfinite/contracts';
import { render } from '@testing-library/react';
import { Mail, Play, Zap } from 'lucide-react';
import { describe, expect, it } from 'vitest';

import { CategoryTile, categoryVisuals, nodeTypeIcon } from './node-visuals';

describe('node-visuals', () => {
  it('categoryVisuals cubre todas las categorías con su baldosa', () => {
    for (const category of NODE_CATEGORIES) {
      expect(categoryVisuals[category].tileClass).toBe(`bg-category-${category} text-category-foreground`);
    }
    expect(categoryVisuals.trigger.icon).toBe(Zap);
  });

  it('nodeTypeIcon conoce todos los íconos del catálogo; uno desconocido usa el de la categoría', () => {
    const icons = new Set(KNOWN_NODE_ICONS.map((icon) => nodeTypeIcon(icon, 'subprocess')));
    expect(icons.size).toBe(KNOWN_NODE_ICONS.length);
    expect(icons.has(categoryVisuals.subprocess.icon)).toBe(false);
    expect(nodeTypeIcon('mail', 'action')).toBe(Mail);
    expect(nodeTypeIcon('slack', 'action')).toBe(Play);
    expect(nodeTypeIcon(undefined, 'trigger')).toBe(Zap);
    expect(nodeTypeIcon('constructor', 'action')).toBe(Play);
  });

  it('CategoryTile es decorativa y tiene los cuatro tamaños', () => {
    const { container, rerender } = render(<CategoryTile category="logic" icon="git-branch" size="xs" />);
    const tile = container.firstElementChild;
    expect(tile?.getAttribute('aria-hidden')).toBe('true');
    expect(tile?.className).toContain('bg-category-logic');
    expect(tile?.className).toContain('size-4');
    for (const [size, box] of [
      ['sm', 'size-5'],
      ['md', 'size-7'],
      ['lg', 'size-9'],
    ] as const) {
      rerender(<CategoryTile category="logic" size={size} />);
      expect(container.firstElementChild?.className).toContain(box);
    }
  });
});
