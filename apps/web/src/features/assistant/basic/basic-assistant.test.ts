import { describe, expect, it } from 'vitest';

import { BasicAssistant, draftFromDescription, guessProcessName, splitIntoSteps } from './basic-assistant';

const texts = (description: string) => splitIntoSteps(description).map((step) => step.text);

describe('splitIntoSteps', () => {
  it('separa por punto y por "después"', () => {
    expect(
      texts('El cliente pide turno por WhatsApp. Reviso la agenda y después le confirmo el horario.'),
    ).toEqual(['El cliente pide turno por WhatsApp', 'Reviso la agenda', 'Le confirmo el horario']);
  });

  it('no corta los horarios con punto', () => {
    expect(texts('Abro a las 9.30. Atiendo al primer cliente.')).toEqual([
      'Abro a las 9.30',
      'Atiendo al primer cliente',
    ]);
  });

  it('acepta listas numeradas y flechas', () => {
    expect(texts('1. Recibo el pedido\n2. Lo preparo\n3. Lo envío')).toEqual([
      'Recibo el pedido',
      'Lo preparo',
      'Lo envío',
    ]);
    expect(texts('Pedido -> Factura → Envío')).toEqual(['Pedido', 'Factura', 'Envío']);
  });

  it('usa las comas solo si no hay otros separadores', () => {
    expect(texts('recibo el pedido, controlo el stock, facturo, lo envío')).toEqual([
      'Recibo el pedido',
      'Controlo el stock',
      'Facturo',
      'Lo envío',
    ]);
  });

  it('no corta palabras que contienen un conector', () => {
    expect(texts('Pido ayuda al equipo. Reviso los luegos')).toEqual(['Pido ayuda al equipo', 'Reviso los luegos']);
  });

  it('marca como decisión las preguntas y los "si ..."', () => {
    const steps = splitIntoSteps('Llega una consulta. ¿es un reclamo? Si es urgente, llamo al cliente. La respondo.');
    expect(steps).toEqual([
      { text: 'Llega una consulta', kind: 'step' },
      { text: '¿Es un reclamo?', kind: 'decision' },
      { text: 'Si es urgente, llamo al cliente', kind: 'decision' },
      { text: 'La respondo', kind: 'step' },
    ]);
  });

  it('saca las muletillas del principio y no repite pasos seguidos', () => {
    expect(texts('Primero reviso la agenda. Y reviso la agenda. Entonces confirmo.')).toEqual([
      'Reviso la agenda',
      'Confirmo',
    ]);
  });

  it('corta los pasos muy largos en una palabra completa', () => {
    const [first] = texts(`${'palabra '.repeat(40)}. Fin del proceso`);
    expect(first?.length).toBeLessThanOrEqual(120);
    expect(first?.endsWith('…')).toBe(true);
  });
});

describe('guessProcessName', () => {
  it('reconoce el tema del proceso', () => {
    expect(guessProcessName('El cliente saca turno')).toBe('Turnos y reservas');
    expect(guessProcessName('Controlo el inventario')).toBe('Stock');
    expect(guessProcessName('Hola, ¿cómo estás?')).toBeNull();
  });
});

describe('draftFromDescription', () => {
  it('necesita al menos dos pasos', () => {
    expect(draftFromDescription('Hola', 'Nuevo proceso')).toBeNull();
  });

  it('usa el nombre de respaldo si no reconoce el tema', () => {
    expect(draftFromDescription('Abro el local. Limpio todo.', 'Apertura')?.name).toBe('Apertura');
  });
});

describe('BasicAssistant', () => {
  it('responde con el borrador y sin marcar degradado', async () => {
    const reply = await new BasicAssistant().reply({
      message: 'Recibo el pedido. Lo envío.',
      context: { businessName: 'X', tools: [] },
      history: [],
    });
    expect(reply).toMatchObject({ kind: 'basic', degraded: false, draft: { name: 'Ventas y pedidos' } });
  });
});
