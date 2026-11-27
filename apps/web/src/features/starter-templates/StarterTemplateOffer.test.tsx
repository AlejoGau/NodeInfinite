// @vitest-environment jsdom
import '../../test/dom-setup';

import type { BoardElement, BusinessProfile } from '@nodeinfinite/contracts';
import { render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '../../components/ui/toast';
import { fixtureCatalogSource } from '../../test/fixtures/catalog-source';
import { memoryFlowPersistence } from '../flow-document';
import { HomeScreen } from '../home/HomeScreen';
import { STARTER_OFFER_KEY, useStarterTemplateOffer, type StarterTemplateListener } from '.';

const PROFILE: BusinessProfile = {
  schemaVersion: 1,
  businessName: 'Peluquería Marta',
  industry: 'beauty',
  tools: ['whatsapp'],
  priority: 'appointments',
  completedAt: '2026-11-26T12:00:00.000Z',
};

function renderHome(onEvent?: StarterTemplateListener) {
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
        onStarterTemplateEvent={onEvent}
      />
    </ToastProvider>,
  );
}

const findChoice = () => screen.findByRole('dialog', { name: '¿Cómo querés arrancar tu tablero?' });

describe('oferta de plantilla en el primer ingreso', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('con el tablero vacío y una prioridad, ofrece los tres caminos y muestra los pasos del ejemplo', async () => {
    renderHome();
    const dialog = await findChoice();

    expect(within(dialog).getByText(/Elegiste ordenar primero «Turnos y reservas»/)).toBeTruthy();
    const example = within(dialog).getByRole('button', { name: /Arrancar con un ejemplo/ });
    expect(example.textContent).toContain('Es un punto de partida');
    expect(document.activeElement).toBe(example);
    expect(within(dialog).getByRole('button', { name: /Contárselo al asistente/ })).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: /Dibujar desde cero/ })).toBeTruthy();
    const preview = within(dialog).getByRole('list', { name: 'Pasos del ejemplo' });
    const steps = within(preview).getAllByRole('listitem');
    expect(steps).toHaveLength(6);
    expect(steps[2]?.textContent).toBe('3¿Hay lugar en ese horario?Decisión');
  });

  it('«Arrancar con un ejemplo» dibuja el proceso en el tablero, y se puede deshacer', async () => {
    const user = userEvent.setup();
    const events = vi.fn<StarterTemplateListener>();
    renderHome(events);
    const dialog = await findChoice();

    await user.click(within(dialog).getByRole('button', { name: /Arrancar con un ejemplo/ }));

    expect(screen.queryByRole('dialog')).toBeNull();
    const canvas = screen.getByLabelText('Tablero de procesos');
    await waitFor(() => expect(within(canvas).getByText('Turnos del salón')).toBeTruthy());
    expect(within(canvas).getByText('Reviso la agenda de cada profesional')).toBeTruthy();
    const toast = screen.getByText(/Agregamos el ejemplo «Turnos del salón»/).parentElement;
    expect(toast).toBeTruthy();
    expect(events).toHaveBeenCalledWith({ type: 'choice', choice: 'example', priority: 'appointments' });

    await user.click(within(toast as HTMLElement).getByRole('button', { name: 'Deshacer' }));
    expect(await screen.findByText('Tu tablero está vacío')).toBeTruthy();
    expect(within(canvas).queryByText('Turnos del salón')).toBeNull();
    // Deshacer el agregado cuenta como borrar el ejemplo.
    expect(events).toHaveBeenCalledWith({ type: 'outcome', outcome: 'deleted', priority: 'appointments' });
  });

  it('«Contárselo al asistente» abre el asistente y deja el tablero vacío', async () => {
    window.localStorage.setItem('nodeinfinite.assistant.open', 'false');
    const user = userEvent.setup();
    renderHome();
    const dialog = await findChoice();
    expect(screen.queryByRole('complementary', { name: 'Asistente' })).toBeNull();

    await user.click(within(dialog).getByRole('button', { name: /Contárselo al asistente/ }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByRole('complementary', { name: 'Asistente' })).toBeTruthy();
    expect(screen.getByText('Tu tablero está vacío')).toBeTruthy();
  });

  it('«Dibujar desde cero» cierra la elección y deja el tablero vacío', async () => {
    const user = userEvent.setup();
    const events = vi.fn<StarterTemplateListener>();
    renderHome(events);

    await user.click(within(await findChoice()).getByRole('button', { name: /Dibujar desde cero/ }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Tu tablero está vacío')).toBeTruthy();
    expect(events).toHaveBeenCalledWith({ type: 'choice', choice: 'scratch', priority: 'appointments' });
  });

  it('se ofrece una sola vez: al volver a entrar ya no aparece', async () => {
    const first = renderHome();
    await findChoice();
    first.unmount();

    renderHome();
    expect(await screen.findByText('Tu tablero está vacío')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('useStarterTemplateOffer', () => {
  const sticky: BoardElement = {
    id: 'sticky',
    kind: 'sticky',
    color: 'yellow',
    text: 'Comprar tinturas',
    geometry: { x: 0, y: 0, width: 200, height: 120 },
  };

  function offerOpen(
    profile: Pick<BusinessProfile, 'industry' | 'priority'>,
    elements: readonly BoardElement[] = [],
  ): boolean {
    const board = { subscribe: () => () => {}, getSnapshot: () => ({ elements }) };
    const { result, unmount } = renderHook(() =>
      useStarterTemplateOffer({
        profile,
        board,
        boardReady: true,
        boardEmpty: elements.length === 0,
        visible: true,
      }),
    );
    const open = result.current.open;
    unmount();
    return open;
  }

  it('se ofrece con el tablero vacío y una prioridad conocida', () => {
    expect(offerOpen(PROFILE)).toBe(true);
  });

  it('no se ofrece si el tablero ya tiene elementos, ni después aunque se vacíe', () => {
    expect(offerOpen(PROFILE, [sticky])).toBe(false);
    expect(window.localStorage.getItem(STARTER_OFFER_KEY)).not.toBeNull();
    expect(offerOpen(PROFILE)).toBe(false);
  });

  it('no se ofrece sin prioridad ni con «Otra cosa»', () => {
    expect(offerOpen({ industry: 'beauty' })).toBe(false);
    expect(offerOpen({ industry: 'beauty', priority: 'other' })).toBe(false);
  });
});
