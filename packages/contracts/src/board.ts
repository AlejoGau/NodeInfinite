import { z } from 'zod';

/**
 * Documento del lienzo (vista negocio). Ver docs/04-modelo-de-dominio.md.
 *
 * Reglas de geometría:
 * - Si un elemento tiene `frameId`, su posición es relativa al marco que lo contiene.
 * - Si no lo tiene, su posición es absoluta en el lienzo.
 */

export const BOARD_SCHEMA_VERSION = 1;

export const STICKY_COLORS = ['yellow', 'green', 'orange', 'pink', 'violet', 'blue'] as const;
export type StickyColor = (typeof STICKY_COLORS)[number];

export const SHAPE_VARIANTS = ['rectangle', 'diamond', 'ellipse'] as const;
export type ShapeVariant = (typeof SHAPE_VARIANTS)[number];

export const ELEMENT_SIDES = ['top', 'right', 'bottom', 'left'] as const;
export type ElementSide = (typeof ELEMENT_SIDES)[number];

export const MAX_ELEMENT_TEXT_LENGTH = 2000;
export const MAX_FRAME_TITLE_LENGTH = 120;

const elementId = z.string().min(1).max(64);

const geometrySchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().finite().positive(),
  height: z.number().finite().positive(),
});
export type Geometry = z.infer<typeof geometrySchema>;

export const MAX_AUTOMATION_NOTE_LENGTH = 500;
/** Pedido de automatización (doc 05). Lo pone el negocio; queda resuelto cuando el elemento se vincula. */
export const automationRequestSchema = z.object({
  note: z.string().max(MAX_AUTOMATION_NOTE_LENGTH).optional(),
  requestedAt: z.iso.datetime(),
});
export type AutomationRequest = z.infer<typeof automationRequestSchema>;

/**
 * El pedido de automatización es opcional y aditivo, así que BOARD_SCHEMA_VERSION no cambia. Nunca se marca como
 * "resuelto": se calcula, porque un elemento vinculado gana sobre su pedido.
 */
const contentElementBase = {
  id: elementId,
  geometry: geometrySchema,
  text: z.string().max(MAX_ELEMENT_TEXT_LENGTH),
  frameId: elementId.optional(),
  automationRequest: automationRequestSchema.optional(),
};

export const stickyElementSchema = z.object({
  ...contentElementBase,
  kind: z.literal('sticky'),
  color: z.enum(STICKY_COLORS),
});

export const shapeElementSchema = z.object({
  ...contentElementBase,
  kind: z.literal('shape'),
  variant: z.enum(SHAPE_VARIANTS),
});

export const textElementSchema = z.object({
  ...contentElementBase,
  kind: z.literal('text'),
});

/** Un marco es un proceso: agrupa sus pasos en el lienzo. */
export const frameElementSchema = z.object({
  id: elementId,
  kind: z.literal('frame'),
  geometry: geometrySchema,
  title: z.string().max(MAX_FRAME_TITLE_LENGTH),
});

export const boardElementSchema = z.discriminatedUnion('kind', [
  stickyElementSchema,
  shapeElementSchema,
  textElementSchema,
  frameElementSchema,
]);

export type StickyElement = z.infer<typeof stickyElementSchema>;
export type ShapeElement = z.infer<typeof shapeElementSchema>;
export type TextElement = z.infer<typeof textElementSchema>;
export type FrameElement = z.infer<typeof frameElementSchema>;
export type BoardElement = z.infer<typeof boardElementSchema>;
export type ContentElement = StickyElement | ShapeElement | TextElement;
export type BoardElementKind = BoardElement['kind'];

export const connectorSchema = z.object({
  id: elementId,
  from: elementId,
  to: elementId,
  fromSide: z.enum(ELEMENT_SIDES).optional(),
  toSide: z.enum(ELEMENT_SIDES).optional(),
});
export type Connector = z.infer<typeof connectorSchema>;

export function isFrame(element: BoardElement): element is FrameElement {
  return element.kind === 'frame';
}

export function isContentElement(element: BoardElement): element is ContentElement {
  return element.kind !== 'frame';
}
