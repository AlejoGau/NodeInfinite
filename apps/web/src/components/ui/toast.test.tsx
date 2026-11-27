// @vitest-environment jsdom
import '../../test/dom-setup';

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ToastProvider, useAnnounce, useToast } from './toast';

function Probe() {
  const announce = useAnnounce();
  const showToast = useToast();
  return (
    <>
      <button type="button" onClick={() => announce('Nodo agregado: Enviar email')}>
        Anunciar
      </button>
      <button type="button" onClick={() => showToast('Nodo eliminado')}>
        Avisar
      </button>
    </>
  );
}

describe('useAnnounce', () => {
  it('escribe en la región role=status de los avisos, sin aviso visible y sin otra región aria-live', () => {
    render(
      <ToastProvider>
        <Probe />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Anunciar' }));

    const regions = document.querySelectorAll('[aria-live]');
    expect(regions).toHaveLength(1);
    const status = screen.getByRole('status');
    expect(status).toBe(regions[0]);
    const message = screen.getByText('Nodo agregado: Enviar email');
    expect(status.contains(message)).toBe(true);
    expect(message.classList.contains('sr-only')).toBe(true);
    // Sin aviso visible: no hay botón de cerrar dentro de la región.
    expect(status.querySelector('button')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Avisar' }));
    expect(document.querySelectorAll('[aria-live]')).toHaveLength(1);
    expect(status.textContent).toContain('Nodo eliminado');
  });

  it('fuera de ToastProvider, falla con un mensaje claro', () => {
    function Lonely() {
      useAnnounce();
      return null;
    }
    expect(() => render(<Lonely />)).toThrow(/ToastProvider/);
  });
});
