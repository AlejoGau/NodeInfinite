// @vitest-environment jsdom
import '../test/dom-setup';

import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useTheme } from './use-theme';

describe('useTheme', () => {
  it('dos componentes ven el mismo tema después de toggle, y se aplica y se guarda', () => {
    const first = renderHook(() => useTheme());
    const second = renderHook(() => useTheme());
    const initial = first.result.current.theme;
    expect(second.result.current.theme).toBe(initial);

    act(() => first.result.current.toggle());

    const toggled = initial === 'dark' ? 'light' : 'dark';
    expect(first.result.current.theme).toBe(toggled);
    expect(second.result.current.theme).toBe(toggled);
    expect(document.documentElement.dataset.theme).toBe(toggled);
    expect(window.localStorage.getItem('nodeinfinite.theme')).toBe(toggled);

    act(() => second.result.current.toggle());
    expect(first.result.current.theme).toBe(initial);
  });
});
