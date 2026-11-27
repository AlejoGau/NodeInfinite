// @vitest-environment jsdom
import '../../test/dom-setup';

import type { BusinessProfile } from '@nodeinfinite/contracts';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '../../components/ui/toast';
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

const NO_TRIGGER = 'Falta un disparador activo: es el nodo que hace empezar el proceso.';

function boardNode(text: string): HTMLElement {
  const found = [...document.querySelectorAll<HTMLElement>('.react-flow__node')].find((node) =>
    node.getAttribute('aria-label')?.includes(text),
  );
  if (!found) throw new Error(`No está el elemento «${text}»`);
  return found;
}

/** Los botones dentro del lienzo se activan con click: d3-zoom no acepta el mousedown sintético de user-event. */
function canvasButton(name: string): HTMLElement {
  const canvas = document.querySelector<HTMLElement>('.react-flow');
  if (!canvas) throw new Error('No hay lienzo');
  return within(canvas).getByRole('button', { name });
}

async function openProblems() {
  const expand = screen.queryByRole('button', { name: 'Expandir el panel de diagnósticos' });
  if (expand) fireEvent.click(expand);
  fireEvent.click(screen.getByRole('tab', { name: /^Problemas/ }));
  return screen.findByRole('region', { name: 'Diagnósticos' });
}

describe('Recorrido entre las dos vistas (docs/12 §12, U8)', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
    // La oferta de plantilla del primer ingreso se prueba aparte (StarterTemplateOffer.test.tsx).
    window.localStorage.setItem(STARTER_OFFER_KEY, 'offered');
    stubViewportWidth(1440);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
  });

  it('del asistente a la vista técnica y de vuelta, con el catálogo real', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <HomeScreen profile={PROFILE} flowPersistence={memoryFlowPersistence} />
      </ToastProvider>,
    );

    // 1. El asistente, en modo básico, agrega el proceso de turnos.
    const assistant = screen.getByRole('complementary', { name: 'Asistente' });
    await within(assistant).findByText('Modo básico, sin IA');
    await user.type(
      within(assistant).getByLabelText('Mensaje para el asistente'),
      'El cliente pide turno por WhatsApp. Reviso la agenda. ¿Hay lugar? Le confirmo el horario.{Enter}',
    );
    await user.click(await within(assistant).findByRole('button', { name: /Agregar al tablero/ }));
    await within(assistant).findByText('Agregado al tablero');

    // 2. Se selecciona «Le confirmo el horario» y se convierte con «Enviar email».
    await waitFor(() => boardNode('Le confirmo el horario'));
    fireEvent.click(boardNode('Le confirmo el horario'));
    fireEvent.click(await waitFor(() => canvasButton('Convertir en paso automatizado')));
    const dialog = await screen.findByRole('dialog', { name: 'Convertir en paso automatizado' });
    await user.type(await within(dialog).findByRole('combobox'), 'email');
    await user.click((await within(dialog).findAllByRole('option', { name: /Enviar email/ }))[0]!);
    const edgesStep = within(dialog).queryByRole('button', { name: 'Ahora no' });
    if (edgesStep) await user.click(edgesStep);

    // 3. La insignia dice «En construcción».
    await waitFor(() =>
      expect(boardNode('Le confirmo el horario').getAttribute('aria-label')).toContain(
        'Estado: En construcción.',
      ),
    );
    expect(boardNode('Le confirmo el horario').querySelector('.nf-step-badge')?.textContent).toBe(
      'En construcción',
    );

    // 4. «Ver en vista técnica» lleva al nodo, con el inspector abierto y el problema del disparador.
    fireEvent.click(canvasButton('Ver en vista técnica'));
    await waitFor(() => expect(window.location.pathname).toMatch(/^\/p\/[^/]+\/flow$/));
    const processId = window.location.pathname.split('/')[2];
    const emailNodeId = new URLSearchParams(window.location.search).get('node');
    expect(emailNodeId).toBeTruthy();
    const inspector = await screen.findByRole('complementary', { name: 'Inspector del nodo' });
    expect(within(inspector).getAllByText(/Le confirmo el horario/).length).toBeGreaterThan(0);
    await waitFor(() =>
      expect(
        document.querySelector(`.react-flow__node[data-id="${emailNodeId}"]`)?.classList.contains('selected'),
      ).toBe(true),
    );
    const problems = await openProblems();
    await waitFor(() => expect(problems.textContent).toContain(NO_TRIGGER));

    // 5. Desde la paleta se agrega «Disparador manual».
    fireEvent.click(canvasButton('Agregar nodo'));
    const palette = await screen.findByRole('dialog', { name: 'Agregar nodo' });
    await user.type(within(palette).getByRole('combobox'), 'manual');
    await user.click((await within(palette).findAllByRole('option', { name: /Disparador manual/ }))[0]!);
    expect(await screen.findByText('Nodo «Disparador manual» agregado')).toBeTruthy();

    // 6. Se conecta con «Conexiones…» y el problema desaparece.
    fireEvent.click(await waitFor(() => canvasButton('Conexiones…')));
    const connections = await screen.findByRole('dialog', { name: /^Conexiones de/ });
    await user.click(within(connections).getByRole('tab', { name: 'Conectar con…' }));
    const target = within(connections)
      .getAllByRole('option')
      .find((option) => option.textContent?.includes('Le confirmo el horario'));
    await user.click(target!);
    expect(
      await screen.findByText(/^Conectado: «Disparador manual» → «Le confirmo el horario»/),
    ).toBeTruthy();
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'Diagnósticos' }).textContent).not.toContain(NO_TRIGGER),
    );

    // 7. «Ver en el tablero» vuelve al tablero con el elemento seleccionado.
    fireEvent.click(document.querySelector<HTMLElement>(`.react-flow__node[data-id="${emailNodeId}"]`)!);
    fireEvent.click(await waitFor(() => canvasButton('Ver en el tablero')));
    await waitFor(() => expect(window.location.pathname).toBe(`/p/${processId}/board`));
    expect(new URLSearchParams(window.location.search).get('element')).toBeTruthy();
    await waitFor(() =>
      expect(boardNode('Le confirmo el horario').classList.contains('selected')).toBe(true),
    );

    // 8. «Atrás» vuelve a la vista técnica.
    window.history.back();
    await waitFor(() => expect(window.location.pathname).toBe(`/p/${processId}/flow`));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Vista técnica: «Turnos y reservas»' }),
    ).toBeTruthy();
  }, 30_000);
});
