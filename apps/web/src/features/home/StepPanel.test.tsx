// @vitest-environment jsdom
import '../../test/dom-setup';

import type { BusinessProfile } from '@nodeinfinite/contracts';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '../../components/ui/toast';
import { fixtureCatalogSource } from '../../test/fixtures/catalog-source';
import { stubViewportWidth } from '../../test/viewport';
import { memoryFlowPersistence } from '../flow-document';
import { HomeScreen } from './HomeScreen';

const PROFILE: BusinessProfile = {
  schemaVersion: 1,
  businessName: 'Peluquería Marta',
  industry: 'beauty',
  tools: ['whatsapp'],
  priority: 'appointments',
  completedAt: '2026-11-26T12:00:00.000Z',
};

const PROCESS = 'Turnos del salón';
const STEP = 'Le confirmo el turno y el precio';
const OTHER_STEP = 'Reviso la agenda de cada profesional';
const NO_TRIGGER = 'Falta un disparador activo: es el nodo que hace empezar el proceso.';

function boardRoot(): HTMLElement {
  const main = document.querySelector('main');
  if (!main) throw new Error('No hay tablero');
  return main;
}

function boardNode(text: string): HTMLElement {
  const found = [...boardRoot().querySelectorAll<HTMLElement>('.react-flow__node')].find((node) =>
    node.getAttribute('aria-label')?.includes(text),
  );
  if (!found) throw new Error(`No está el elemento «${text}»`);
  return found;
}

/** La barra superior: el primer `header` (el inspector y los paneles tienen los suyos). */
function topBar(): HTMLElement {
  const header = document.querySelector<HTMLElement>('header');
  if (!header) throw new Error('No hay barra superior');
  return header;
}

const stepPanel = () => screen.findByRole('complementary', { name: 'Detalle del paso' });

/** El tablero con el ejemplo de la plantilla de arranque: el proceso «Turnos del salón» con seis pasos. */
async function renderWithExample(): Promise<UserEvent> {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }),
  );
  const user = userEvent.setup();
  render(
    <ToastProvider>
      <HomeScreen profile={PROFILE} catalogSource={fixtureCatalogSource} flowPersistence={memoryFlowPersistence} />
    </ToastProvider>,
  );
  const choice = await screen.findByRole('dialog', { name: '¿Cómo querés arrancar tu tablero?' });
  await user.click(within(choice).getByRole('button', { name: /Arrancar con un ejemplo/ }));
  await waitFor(() => boardNode(STEP));
  return user;
}

/** Convierte el paso desde el panel, con «Enviar email». */
async function convertFromPanel(user: UserEvent, panel: HTMLElement) {
  await user.click(within(panel).getByRole('button', { name: 'Convertir en paso automatizado' }));
  const dialog = await screen.findByRole('dialog', { name: 'Convertir en paso automatizado' });
  await user.type(await within(dialog).findByRole('combobox'), 'email');
  await user.click((await within(dialog).findAllByRole('option', { name: /Enviar email/ }))[0]!);
  const edgesStep = within(dialog).queryByRole('button', { name: 'Ahora no' });
  if (edgesStep) await user.click(edgesStep);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
}

describe('Panel del paso (ADR-0017)', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
    window.localStorage.clear();
    stubViewportWidth(1440);
  });

  it('un paso sin lógica explica qué es y ofrece convertirlo; ya convertido, muestra sus nodos, el inspector y sus problemas', async () => {
    const user = await renderWithExample();
    expect(screen.getByRole('complementary', { name: 'Asistente' })).toBeTruthy();

    fireEvent.click(boardNode(STEP));
    let panel = await stepPanel();
    expect(within(panel).getByRole('heading', { level: 2, name: STEP })).toBeTruthy();
    expect(within(panel).getByText('Documentación')).toBeTruthy();
    expect(within(panel).getByText('Este paso todavía no se hace solo')).toBeTruthy();
    expect(within(panel).queryByRole('button', { name: 'Abrir en grande' })).toBeNull();
    // Un panel por vez a la derecha: el del paso tapa al asistente.
    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Asistente' })).toBeNull());

    await convertFromPanel(user, panel);

    panel = await stepPanel();
    await waitFor(() => expect(within(panel).getByText('En construcción')).toBeTruthy());
    expect(await within(panel).findByRole('heading', { name: 'Lo que hace este paso' })).toBeTruthy();
    const flow = await waitFor(() => {
      const canvas = panel.querySelector<HTMLElement>('.react-flow');
      if (!canvas) throw new Error('Sin flujo chico');
      return canvas;
    });
    expect(flow.querySelectorAll('.react-flow__node')).toHaveLength(1);
    // Modo compacto: sin minimapa ni barra de herramientas.
    expect(flow.querySelector('.react-flow__minimap')).toBeNull();
    expect(within(flow).queryByRole('button', { name: 'Agregar nodo' })).toBeNull();
    const inspector = await within(panel).findByRole('complementary', { name: 'Inspector del nodo' });
    expect(within(inspector).getByRole('tab', { name: /Parámetros/ })).toBeTruthy();
    // Los problemas son los de sus nodos: el del disparador es del proceso.
    const problems = within(panel).getByRole('region', { name: 'Problemas' });
    await waitFor(() => expect(problems.textContent).toMatch(/Para|Asunto/));
    expect(problems.textContent).not.toContain(NO_TRIGGER);
  }, 30_000);

  it('seleccionar el marco muestra el flujo completo del proceso y su cobertura', async () => {
    const user = await renderWithExample();
    fireEvent.click(boardNode(STEP));
    await convertFromPanel(user, await stepPanel());

    fireEvent.click(boardNode(PROCESS));
    const panel = await screen.findByRole('complementary', { name: 'Detalle del proceso' });
    expect(within(panel).getByRole('heading', { level: 2, name: PROCESS })).toBeTruthy();
    await waitFor(() => expect(within(panel).getByText('1 de 6 pasos en construcción')).toBeTruthy());
    expect(await within(panel).findByRole('heading', { name: 'El flujo del proceso' })).toBeTruthy();
    await waitFor(() => expect(panel.querySelectorAll('.react-flow__node')).toHaveLength(1));
    const problems = within(panel).getByRole('region', { name: 'Problemas' });
    await waitFor(() => expect(problems.textContent).toContain(NO_TRIGGER));
  }, 30_000);

  it('«Abrir en grande» abre la vista técnica en ese nodo; «atrás» y «Volver al tablero» vuelven con el panel', async () => {
    const user = await renderWithExample();
    fireEvent.click(boardNode(STEP));
    await convertFromPanel(user, await stepPanel());
    const stepElementId = boardNode(STEP).dataset.id;

    await user.click(within(await stepPanel()).getByRole('button', { name: 'Abrir en grande' }));
    await waitFor(() => expect(window.location.pathname).toMatch(/^\/p\/[^/]+\/flow$/));
    const processId = window.location.pathname.split('/')[2];
    expect(new URLSearchParams(window.location.search).get('node')).toBeTruthy();
    expect(
      await screen.findByRole('heading', { level: 1, name: `Vista técnica: «${PROCESS}»` }),
    ).toBeTruthy();
    expect(screen.queryByRole('complementary', { name: 'Detalle del paso' })).toBeNull();

    // «Atrás» vuelve al tablero con el paso seleccionado y su panel.
    act(() => window.history.back());
    await waitFor(() => expect(window.location.pathname).toBe(`/p/${processId}/board`));
    expect(new URLSearchParams(window.location.search).get('element')).toBe(stepElementId);
    let panel = await stepPanel();
    expect(within(panel).getByRole('heading', { level: 2, name: STEP })).toBeTruthy();

    // «Volver al tablero», desde la barra de la vista en grande, también.
    await user.click(within(panel).getByRole('button', { name: 'Abrir en grande' }));
    await screen.findByRole('heading', { level: 1, name: `Vista técnica: «${PROCESS}»` });
    await user.click(within(topBar()).getByRole('button', { name: 'Volver al tablero' }));
    await waitFor(() => expect(window.location.pathname).toBe(`/p/${processId}/board`));
    expect(new URLSearchParams(window.location.search).get('element')).toBe(stepElementId);
    panel = await stepPanel();
    expect(within(panel).getByRole('heading', { level: 2, name: STEP })).toBeTruthy();
  }, 30_000);

  it('Esc cierra el panel y devuelve el foco al elemento del tablero; otro paso lo vuelve a abrir', async () => {
    await renderWithExample();
    fireEvent.click(boardNode(STEP));
    const panel = await stepPanel();
    const close = within(panel).getByRole('button', { name: 'Cerrar el panel' });
    act(() => close.focus());

    fireEvent.keyDown(close, { key: 'Escape' });

    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Detalle del paso' })).toBeNull());
    expect(document.activeElement).toBe(boardNode(STEP));
    // El asistente, que estaba abierto, vuelve.
    expect(await screen.findByRole('complementary', { name: 'Asistente' })).toBeTruthy();

    fireEvent.click(boardNode(OTHER_STEP));
    expect(within(await stepPanel()).getByRole('heading', { level: 2, name: OTHER_STEP })).toBeTruthy();
  }, 30_000);

  it('por debajo de 768 px, «Abrir en grande» queda con aria-disabled y explica por qué', async () => {
    stubViewportWidth(600);
    const user = await renderWithExample();
    fireEvent.click(boardNode(PROCESS));
    const panel = await screen.findByRole('complementary', { name: 'Detalle del proceso' });
    const openLarge = within(panel).getByRole('button', { name: 'Abrir en grande' });
    expect(openLarge.getAttribute('aria-disabled')).toBe('true');
    expect(openLarge.getAttribute('data-tooltip')).toBe('La vista en grande necesita una pantalla más grande');

    await user.click(openLarge);
    expect(window.location.pathname).toBe('/');
  }, 30_000);
});
