// @vitest-environment jsdom
import '../../test/dom-setup';

import type { BusinessProfile } from '@nodeinfinite/contracts';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '../../components/ui/toast';
import { fixtureCatalogSource } from '../../test/fixtures/catalog-source';
import { stubViewportWidth } from '../../test/viewport';
import { memoryFlowPersistence } from '../flow-document';
import { STARTER_OFFER_KEY } from '../starter-templates';
import { HomeScreen } from './HomeScreen';

const PROFILE: BusinessProfile = {
  schemaVersion: 1,
  businessName: 'Peluquería Marta',
  industry: 'beauty',
  tools: ['whatsapp'],
  priority: 'appointments',
  completedAt: '2026-11-26T12:00:00.000Z',
};

function renderHome() {
  // Sin IA local: el asistente responde en modo básico.
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }),
  );
  return render(
    <ToastProvider>
      <HomeScreen
        profile={PROFILE}
        catalogSource={fixtureCatalogSource}
        flowPersistence={memoryFlowPersistence}
      />
    </ToastProvider>,
  );
}

describe('HomeScreen', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
    // La oferta de plantilla del primer ingreso se prueba aparte (StarterTemplateOffer.test.tsx).
    window.localStorage.setItem(STARTER_OFFER_KEY, 'offered');
  });

  it('muestra el tablero vacío, el negocio y el asistente en modo básico', async () => {
    renderHome();

    expect(screen.getByText('Peluquería Marta')).toBeTruthy();
    expect(await screen.findByText('Tu tablero está vacío')).toBeTruthy();
    const assistant = screen.getByRole('complementary', { name: 'Asistente' });
    expect(await within(assistant).findByText('Modo básico, sin IA')).toBeTruthy();
    expect(within(assistant).getByText(/Contame cómo funciona un proceso de Peluquería Marta/)).toBeTruthy();
  });

  it('el asistente propone un proceso y lo dibuja en el tablero al aceptarlo', async () => {
    const user = userEvent.setup();
    renderHome();
    const assistant = screen.getByRole('complementary', { name: 'Asistente' });
    await within(assistant).findByText('Modo básico, sin IA');

    await user.type(
      within(assistant).getByLabelText('Mensaje para el asistente'),
      'El cliente pide turno por WhatsApp. Reviso la agenda. ¿Hay lugar? Le confirmo el horario.{Enter}',
    );

    const proposal = await within(assistant).findByText('Propuesta: Turnos y reservas');
    const card = proposal.parentElement;
    expect(card).toBeTruthy();
    const steps = within(card as HTMLElement).getAllByRole('listitem');
    expect(steps.map((step) => step.textContent)).toEqual([
      '1El cliente pide turno por WhatsApp',
      '2Reviso la agenda',
      '3¿Hay lugar?Decisión',
      '4Le confirmo el horario',
    ]);

    await user.click(within(assistant).getByRole('button', { name: /Agregar al tablero/ }));

    expect(await within(assistant).findByText('Agregado al tablero')).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('Tu tablero está vacío')).toBeNull());
    const canvas = screen.getByLabelText('Tablero de procesos');
    expect(within(canvas).getByText('Reviso la agenda')).toBeTruthy();
    expect(within(canvas).getByText('Turnos y reservas')).toBeTruthy();
    expect(screen.getByText('Proceso «Turnos y reservas» agregado al tablero')).toBeTruthy();
  });

  it('se puede cerrar y volver a abrir el asistente sin perder la conversación', async () => {
    const user = userEvent.setup();
    renderHome();
    const assistant = screen.getByRole('complementary', { name: 'Asistente' });
    await user.type(within(assistant).getByLabelText('Mensaje para el asistente'), 'Hola{Enter}');
    await within(assistant).findByText(/necesito al menos dos pasos/);

    await user.click(screen.getByRole('button', { name: 'Cerrar asistente' }));
    // Sale con una animación corta antes de desmontarse.
    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Asistente' })).toBeNull());

    await user.click(screen.getByRole('button', { name: /Asistente/ }));
    expect(await screen.findByText(/necesito al menos dos pasos/)).toBeTruthy();
  });

  it('agrega una nota desde la barra de herramientas y la deja lista para escribir', async () => {
    const user = userEvent.setup();
    renderHome();
    await screen.findByText('Tu tablero está vacío');

    await user.click(screen.getByRole('button', { name: 'Nota' }));

    const editor = await screen.findByLabelText('Texto del elemento');
    await user.type(editor, 'Comprar tinturas');
    await user.keyboard('{Escape}');
    expect(await screen.findByText('Comprar tinturas')).toBeTruthy();
  });

  it('no hay cambio de vista en la barra: «/flow» sin procesos muestra el estado vacío y «Volver al tablero»', async () => {
    stubViewportWidth(1440);
    window.history.replaceState(null, '', '/flow');
    const user = userEvent.setup();
    renderHome();

    expect(await screen.findByText('Todavía no hay procesos')).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Vista' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Técnica' })).toBeNull();
    // El asistente es del tablero.
    expect(screen.queryByRole('complementary', { name: 'Asistente' })).toBeNull();

    await user.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Volver al tablero' }));
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(await screen.findByText('Tu tablero está vacío')).toBeTruthy();
  });
});
