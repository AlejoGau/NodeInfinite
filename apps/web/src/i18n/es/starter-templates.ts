import type { Industry, Priority, ProcessDraft } from '@nodeinfinite/contracts';

/** Elección del primer ingreso y plantillas de arranque según el cuestionario (docs/10-roadmap.md, punto 2). */
export const starterTemplateMessages = {
  'starterTemplate.choice.title': '¿Cómo querés arrancar tu tablero?',
  'starterTemplate.choice.description':
    'Elegiste ordenar primero «{priority}». Elegí cómo empezar; después podés cambiar todo.',
  'starterTemplate.choice.optionsLabel': 'Formas de empezar',
  'starterTemplate.choice.example.title': 'Arrancar con un ejemplo',
  'starterTemplate.choice.example.body':
    'Dibujamos «{name}» en el tablero. Es un punto de partida: cambiá, borrá o agregá pasos.',
  'starterTemplate.choice.assistant.title': 'Contárselo al asistente',
  'starterTemplate.choice.assistant.body':
    'Le contás con tus palabras cómo lo hacen hoy y te propone los pasos.',
  'starterTemplate.choice.scratch.title': 'Dibujar desde cero',
  'starterTemplate.choice.scratch.body': 'Arrancás con el tablero vacío y dibujás tus propios pasos.',
  'starterTemplate.preview.label': 'Pasos del ejemplo',
  'starterTemplate.preview.decision': 'Decisión',
  'starterTemplate.toast.added': 'Agregamos el ejemplo «{name}». Es tuyo: editalo como quieras.',
} as const;

/** Una plantilla por prioridad del cuestionario, con variantes por rubro solo donde la redacción cambia de verdad. */
export type StarterTemplateContent = {
  readonly base: ProcessDraft;
  readonly byIndustry?: Partial<Record<Industry, ProcessDraft>>;
};

/** 'other' no tiene plantilla: ese caso cae en el asistente. */
export type StarterPriority = Exclude<Priority, 'other'>;

export const starterTemplateContent: Record<StarterPriority, StarterTemplateContent> = {
  appointments: {
    base: {
      name: 'Turnos y reservas',
      steps: [
        { text: 'El cliente pide un turno', kind: 'step' },
        { text: 'Reviso la agenda', kind: 'step' },
        { text: '¿Hay lugar en ese horario?', kind: 'decision' },
        { text: 'Le confirmo el turno', kind: 'step' },
        { text: 'Le mando un recordatorio el día anterior', kind: 'step' },
        { text: 'Atiendo al cliente', kind: 'step' },
      ],
    },
    byIndustry: {
      beauty: {
        name: 'Turnos del salón',
        steps: [
          { text: 'El cliente pide turno y elige el servicio', kind: 'step' },
          { text: 'Reviso la agenda de cada profesional', kind: 'step' },
          { text: '¿Hay lugar en ese horario?', kind: 'decision' },
          { text: 'Le confirmo el turno y el precio', kind: 'step' },
          { text: 'Le mando un recordatorio el día anterior', kind: 'step' },
          { text: 'Lo atiendo y cobro el servicio', kind: 'step' },
        ],
      },
      health: {
        name: 'Turnos de pacientes',
        steps: [
          { text: 'El paciente pide un turno', kind: 'step' },
          { text: 'Le pido sus datos y su cobertura', kind: 'step' },
          { text: '¿Hay lugar con el profesional?', kind: 'decision' },
          { text: 'Le confirmo el día y la hora', kind: 'step' },
          { text: 'Le mando un recordatorio el día anterior', kind: 'step' },
          { text: 'El profesional atiende al paciente', kind: 'step' },
        ],
      },
    },
  },
  sales: {
    base: {
      name: 'Ventas',
      steps: [
        { text: 'Entra una consulta o un pedido', kind: 'step' },
        { text: 'Le paso el precio y la disponibilidad', kind: 'step' },
        { text: '¿El cliente confirma la compra?', kind: 'decision' },
        { text: 'Cobro la venta', kind: 'step' },
        { text: 'Entrego el pedido', kind: 'step' },
        { text: 'Le pregunto cómo le fue', kind: 'step' },
      ],
    },
    byIndustry: {
      retail: {
        name: 'Ventas del comercio',
        steps: [
          { text: 'Entra un pedido por WhatsApp o la web', kind: 'step' },
          { text: 'Controlo el stock del producto', kind: 'step' },
          { text: '¿Hay stock?', kind: 'decision' },
          { text: 'Cobro el pedido', kind: 'step' },
          { text: 'Preparo el paquete', kind: 'step' },
          { text: 'Lo envío y le aviso al cliente', kind: 'step' },
        ],
      },
      food: {
        name: 'Pedidos',
        steps: [
          { text: 'Entra un pedido para retirar o enviar', kind: 'step' },
          { text: 'Confirmo el pedido y el total', kind: 'step' },
          { text: 'Lo preparamos en la cocina', kind: 'step' },
          { text: '¿Es para enviar?', kind: 'decision' },
          { text: 'Lo despacho con el repartidor', kind: 'step' },
          { text: 'Cobro y cierro el pedido', kind: 'step' },
        ],
      },
    },
  },
  customer_service: {
    base: {
      name: 'Atención de consultas',
      steps: [
        { text: 'Llega una consulta del cliente', kind: 'step' },
        { text: 'La anoto con sus datos', kind: 'step' },
        { text: '¿Es un reclamo?', kind: 'decision' },
        { text: 'Respondo la consulta', kind: 'step' },
        { text: 'Derivo el reclamo a quien corresponde', kind: 'step' },
        { text: 'Le aviso al cliente cuando está resuelto', kind: 'step' },
      ],
    },
  },
  billing: {
    base: {
      name: 'Facturación y cobros',
      steps: [
        { text: 'Termino el trabajo o la venta', kind: 'step' },
        { text: 'Armo la factura', kind: 'step' },
        { text: 'Se la mando al cliente', kind: 'step' },
        { text: '¿Pagó en fecha?', kind: 'decision' },
        { text: 'Le mando un recordatorio de pago', kind: 'step' },
        { text: 'Registro el pago', kind: 'step' },
      ],
    },
  },
  inventory: {
    base: {
      name: 'Control de stock',
      steps: [
        { text: 'Reviso el stock cada semana', kind: 'step' },
        { text: '¿Falta algún producto?', kind: 'decision' },
        { text: 'Hago el pedido al proveedor', kind: 'step' },
        { text: 'Recibo y controlo la mercadería', kind: 'step' },
        { text: 'Actualizo la planilla de stock', kind: 'step' },
      ],
    },
  },
  team_tasks: {
    base: {
      name: 'Tareas del equipo',
      steps: [
        { text: 'Llega una tarea nueva', kind: 'step' },
        { text: 'Le pongo fecha y prioridad', kind: 'step' },
        { text: 'La asigno a alguien del equipo', kind: 'step' },
        { text: 'La persona la hace', kind: 'step' },
        { text: '¿Está bien hecha?', kind: 'decision' },
        { text: 'La doy por terminada', kind: 'step' },
      ],
    },
  },
};
