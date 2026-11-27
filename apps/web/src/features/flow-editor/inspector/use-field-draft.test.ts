// @vitest-environment jsdom
import '../../../test/dom-setup';

import { act, renderHook } from '@testing-library/react';
import type { KeyboardEvent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FIELD_DRAFT_DELAY_MS, useFieldDraft } from './use-field-draft';

type Props = { value: string; onCommit: (draft: string) => boolean };

function setup(initial: string, onCommit: (draft: string) => boolean = () => true) {
  return renderHook((props: Props) => useFieldDraft<string>({ value: props.value, onCommit: props.onCommit }), {
    initialProps: { value: initial, onCommit },
  });
}

describe('useFieldDraft', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('sin cambios propios, adopta el valor que cambia afuera', () => {
    const { result, rerender } = setup('a');
    expect(result.current.draft).toBe('a');
    rerender({ value: 'remoto', onCommit: () => true });
    expect(result.current.draft).toBe('remoto');
    expect(result.current.dirty).toBe(false);
  });

  it('con cambios propios, gana el local al guardar', () => {
    const onCommit = vi.fn(() => true);
    const { result, rerender } = setup('a', onCommit);
    act(() => result.current.setDraft('local'));
    rerender({ value: 'remoto', onCommit });
    expect(result.current.draft).toBe('local');
    act(() => result.current.onBlur());
    expect(onCommit).toHaveBeenCalledWith('local');
    expect(result.current.dirty).toBe(false);
  });

  it('guarda a los 600 ms sin escribir, una sola vez', () => {
    const onCommit = vi.fn(() => true);
    const { result } = setup('', onCommit);
    act(() => result.current.setDraft('h'));
    act(() => vi.advanceTimersByTime(FIELD_DRAFT_DELAY_MS - 100));
    act(() => result.current.setDraft('ho'));
    act(() => vi.advanceTimersByTime(FIELD_DRAFT_DELAY_MS - 1));
    expect(onCommit).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith('ho');
  });

  it('Enter guarda en un campo de una línea', () => {
    const onCommit = vi.fn(() => true);
    const { result } = renderHook(() => useFieldDraft<string>({ value: '', onCommit, commitOnEnter: true }));
    act(() => result.current.setDraft('x'));
    const preventDefault = vi.fn();
    act(() =>
      result.current.onKeyDown({
        key: 'Enter',
        nativeEvent: { isComposing: false },
        preventDefault,
      } as unknown as KeyboardEvent<HTMLElement>),
    );
    expect(onCommit).toHaveBeenCalledWith('x');
    expect(preventDefault).toHaveBeenCalled();
  });

  it('sin cambios no guarda; si el documento rechaza, el borrador queda y lo dice', () => {
    const onCommit = vi.fn(() => false);
    const { result } = setup('a', onCommit);
    act(() => result.current.onBlur());
    expect(onCommit).not.toHaveBeenCalled();
    act(() => result.current.setDraft('b'));
    act(() => result.current.commit());
    expect(onCommit).toHaveBeenCalledWith('b');
    expect(result.current.draft).toBe('b');
    expect(result.current.failed).toBe(true);
  });

  it('al desmontar guarda lo pendiente', () => {
    const onCommit = vi.fn(() => true);
    const { result, unmount } = setup('a', onCommit);
    act(() => result.current.setDraft('pendiente'));
    unmount();
    expect(onCommit).toHaveBeenCalledWith('pendiente');
  });
});
