import type { z } from 'zod';

import type {
  CredentialRequirement,
  NodeCategory,
  NodeDisplay,
  NodePolicy,
  Result,
  SideEffects,
} from '@nodeinfinite/contracts';

import { withConditionalRequirements } from './conditional';
import type {
  NodeExecutionContext,
  NodeFailure,
  NodeResult,
  TriggerActivationContext,
  TriggerEvent,
  TriggerReceiveContext,
  TriggerRegistration,
  WaitResolution,
} from './context';

export type PortDefinition = { readonly name: string; readonly label?: string };
export type DynamicPortsDefinition = {
  readonly fromParameter: string;
  readonly nameField: string;
  readonly labelField: string;
  readonly fallbackLabel: string;
  readonly prefix: string;
  readonly before?: readonly PortDefinition[];
  readonly after?: readonly PortDefinition[];
  /** Por defecto DEFAULT_MAX_DYNAMIC_PORTS. */
  readonly maxPorts?: number;
};
export type PortsDefinition = readonly PortDefinition[] | DynamicPortsDefinition;
export type DynamicOutputDefinition = { readonly fromParameter: string; readonly nameField: string };
export type NodeParametersSchema = z.ZodObject;

export const DEFAULT_MAX_DYNAMIC_PORTS = 20;

interface NodeTypeBase<P extends NodeParametersSchema> {
  readonly type: `${string}.${string}`;
  readonly version: number;
  readonly display: NodeDisplay;
  readonly credentials?: readonly CredentialRequirement[];
  readonly parameters: P;
  /** Nunca se declara "error": aparece solo con onError 'continue' (D5). */
  readonly outputs: PortsDefinition;
  readonly output?: z.ZodType | DynamicOutputDefinition;
  readonly sideEffects: SideEffects;
  readonly defaultPolicy?: NodePolicy;
}

/** execute y resume son métodos, no propiedades: así un NodeDefinition<P> se guarda como AnyNodeType sin `any`. */
export interface NodeDefinition<
  P extends NodeParametersSchema = NodeParametersSchema,
> extends NodeTypeBase<P> {
  readonly kind: 'node';
  readonly category: Exclude<NodeCategory, 'trigger'>;
  readonly inputs: PortsDefinition;
  readonly container?: boolean;
  /** Cuándo está listo con varias entradas (ADR-0011). Por defecto 'allSettled'. Solo lo usa el motor. */
  readiness?(parameters: z.output<P>): 'allSettled' | 'firstDelivered';
  execute(ctx: NodeExecutionContext<z.output<P>>): Promise<NodeResult>;
  /** Cómo sigue después de una espera. Sin resume: success(resolución) por "main". */
  resume?(ctx: NodeExecutionContext<z.output<P>>, resolution: WaitResolution): Promise<NodeResult>;
}

export interface TriggerDefinition<
  P extends NodeParametersSchema = NodeParametersSchema,
> extends NodeTypeBase<P> {
  readonly kind: 'trigger';
  readonly category: 'trigger';
  activate?(ctx: TriggerActivationContext<z.output<P>>): Promise<Result<TriggerRegistration, NodeFailure>>;
  deactivate?(ctx: TriggerActivationContext<z.output<P>>, registration: TriggerRegistration): Promise<void>;
  receive(ctx: TriggerReceiveContext<z.output<P>>, event: TriggerEvent): Promise<NodeResult>;
}

export type AnyNodeType = NodeDefinition | TriggerDefinition;

export function isDynamicPorts(ports: PortsDefinition): ports is DynamicPortsDefinition {
  return !Array.isArray(ports);
}

/**
 * Agrega kind, aplica la obligatoriedad condicional (x-ui.showWhen + requiredWhenShown) con un superRefine en la raíz
 * (no cambia el JSON Schema) y congela el objeto.
 */
export function defineNode<P extends NodeParametersSchema>(
  definition: Omit<NodeDefinition<P>, 'kind'>,
): NodeDefinition<P> {
  return Object.freeze({
    ...definition,
    kind: 'node' as const,
    parameters: withConditionalRequirements(definition.parameters),
  });
}

export function defineTrigger<P extends NodeParametersSchema>(
  definition: Omit<TriggerDefinition<P>, 'kind' | 'category'>,
): TriggerDefinition<P> {
  return Object.freeze({
    ...definition,
    kind: 'trigger' as const,
    category: 'trigger' as const,
    parameters: withConditionalRequirements(definition.parameters),
  });
}
