// @vitest-environment jsdom
import '../../test/dom-setup';

import type { BusinessProfile } from '@nodeinfinite/contracts';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { OnboardingFlow } from './OnboardingFlow';

describe('OnboardingFlow', () => {
  it('recorre las 5 preguntas y entrega el perfil', async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn<(profile: BusinessProfile) => void>();
    render(<OnboardingFlow onComplete={onComplete} />);

    expect(screen.getByText('Pregunta 1 de 5')).toBeTruthy();
    await user.type(screen.getByLabelText('Nombre del negocio'), 'Peluquería Marta');
    await user.click(screen.getByRole('button', { name: /Siguiente/ }));

    await user.click(screen.getByLabelText('Belleza y bienestar'));
    await user.click(screen.getByRole('button', { name: /Siguiente/ }));

    await user.click(screen.getByLabelText('2 a 10'));
    await user.click(screen.getByRole('button', { name: /Siguiente/ }));

    await user.click(screen.getByLabelText('WhatsApp'));
    await user.click(screen.getByLabelText('Agenda o calendario'));
    await user.click(screen.getByRole('button', { name: /Siguiente/ }));

    expect(screen.getByText('Pregunta 5 de 5')).toBeTruthy();
    await user.click(screen.getByLabelText('Turnos y reservas'));
    await user.click(screen.getByRole('button', { name: /Empezar/ }));

    expect(onComplete).toHaveBeenCalledOnce();
    expect(onComplete.mock.calls[0]?.[0]).toMatchObject({
      businessName: 'Peluquería Marta',
      industry: 'beauty',
      teamSize: 'small',
      tools: ['whatsapp', 'calendar'],
      priority: 'appointments',
    });
  });

  it('no avanza sin el nombre del negocio y explica por qué', async () => {
    const user = userEvent.setup();
    render(<OnboardingFlow onComplete={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: /Siguiente/ }));

    expect(screen.getByText('Escribí el nombre de tu negocio para seguir.')).toBeTruthy();
    expect(screen.getByText('Pregunta 1 de 5')).toBeTruthy();
    expect(screen.getByLabelText('Nombre del negocio').getAttribute('aria-invalid')).toBe('true');

    await user.type(screen.getByLabelText('Nombre del negocio'), 'X');
    expect(screen.queryByText('Escribí el nombre de tu negocio para seguir.')).toBeNull();
  });

  it('permite omitir preguntas opcionales y volver atrás', async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn<(profile: BusinessProfile) => void>();
    render(<OnboardingFlow onComplete={onComplete} />);

    await user.type(screen.getByLabelText('Nombre del negocio'), 'Kiosco');
    await user.keyboard('{Enter}');
    expect(screen.getByText('Pregunta 2 de 5')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /Atrás/ }));
    expect(screen.getByLabelText<HTMLInputElement>('Nombre del negocio').value).toBe('Kiosco');
    await user.keyboard('{Enter}');

    for (let step = 2; step <= 5; step++) {
      await user.click(screen.getByRole('button', { name: 'Omitir' }));
    }
    expect(onComplete.mock.calls[0]?.[0]).toMatchObject({ businessName: 'Kiosco', tools: [] });
    expect(onComplete.mock.calls[0]?.[0]).not.toHaveProperty('industry');
  });
});
