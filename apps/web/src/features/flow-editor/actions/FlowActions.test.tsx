// @vitest-environment jsdom
import '../../../test/dom-setup';

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '../../../components/ui/toast';
import { FlowActions } from './FlowActions';

function renderActions(errorCount: number, warningCount: number) {
  const onShowProblems = vi.fn();
  render(
    <ToastProvider>
      <FlowActions errorCount={errorCount} warningCount={warningCount} onShowProblems={onShowProblems} />
    </ToastProvider>,
  );
  return { onShowProblems };
}

describe('FlowActions', () => {
  it('Probar y Publicar tienen aria-disabled (no disabled nativo) y Publicar muestra el contador', () => {
    renderActions(2, 1);
    const test = screen.getByRole('button', { name: 'Probar' });
    const publish = screen.getByRole('button', { name: /^Publicar/ });
    for (const button of [test, publish]) {
      expect(button.getAttribute('aria-disabled')).toBe('true');
      expect(button.hasAttribute('disabled')).toBe(false);
    }
    expect(publish.textContent).toContain('2');
    expect(publish.textContent).toContain('2 errores por resolver');
  });

  it('activarlos muestra el aviso de por qué no están disponibles', async () => {
    const user = userEvent.setup();
    renderActions(0, 0);
    await user.click(screen.getByRole('button', { name: 'Probar' }));
    expect(
      await screen.findByText('Probar va a estar disponible cuando NodeInfinite tenga servidor.'),
    ).toBeTruthy();
    screen.getByRole('button', { name: 'Publicar' }).focus();
    await user.keyboard('{Enter}');
    expect(
      await screen.findByText('Publicar va a estar disponible cuando NodeInfinite tenga servidor.'),
    ).toBeTruthy();
  });

  it('el resumen de problemas abre el panel', async () => {
    const user = userEvent.setup();
    const { onShowProblems } = renderActions(2, 1);
    await user.click(
      screen.getByRole('button', { name: 'Problemas del flujo: 2 errores, 1 advertencia. Ver problemas' }),
    );
    expect(onShowProblems).toHaveBeenCalled();
  });
});
