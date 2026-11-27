import type { JsonValue, Result } from '@nodeinfinite/contracts';

/** Lo que un nodo ve del mundo: todo pasa por su contexto (docs/12 §7.3). */

export type NodeFailure = {
  readonly code: string;
  readonly message: string;
  readonly businessMessage?: string;
  readonly retryable: boolean;
};

export type NodeResult =
  | { readonly kind: 'success'; readonly output: JsonValue; readonly ports?: readonly string[] }
  | { readonly kind: 'wait'; readonly condition: WaitCondition }
  | { readonly kind: 'failure'; readonly failure: NodeFailure };

export type WaitCondition =
  /** ISO 8601. */
  | { readonly until: string }
  | { readonly event: { readonly name: string; readonly timeoutAt?: string } }
  | { readonly task: { readonly taskId: string; readonly dueAt?: string } };

export type WaitResolution =
  | { readonly kind: 'timeReached'; readonly at: string }
  | { readonly kind: 'event'; readonly payload: JsonValue }
  | { readonly kind: 'taskCompleted'; readonly result: JsonValue; readonly completedBy: string }
  | { readonly kind: 'taskExpired' };

export type IncomingData = {
  readonly fromNodeKey: string;
  readonly port: string;
  readonly output: JsonValue;
};
export type DecryptedCredential = { readonly type: string; readonly data: Readonly<Record<string, string>> };

export interface NodeLogger {
  info(message: string, fields?: Readonly<Record<string, JsonValue>>): void;
  warn(message: string, fields?: Readonly<Record<string, JsonValue>>): void;
  error(message: string, fields?: Readonly<Record<string, JsonValue>>): void;
}

export interface NodeExecutionContext<P> {
  /** Ya resueltos y validados contra el schema. */
  readonly parameters: P;
  /** Atajo: una sola conexión de entrada. */
  readonly input: JsonValue | undefined;
  /** Todas las ramas que entregaron (Unir). */
  readonly inputs: readonly IncomingData[];
  readonly credentials: { get(name: string): Promise<Result<DecryptedCredential, NodeFailure>> };
  readonly services: NodeServices;
  readonly logger: NodeLogger;
  readonly clock: { now(): Date };
  readonly idempotencyKey: string;
  readonly execution: { readonly id: string; readonly test: boolean; readonly timezone: string };
  readonly signal: AbortSignal;
  success(output: JsonValue, options?: { ports?: readonly string[] }): NodeResult;
  wait(condition: WaitCondition): NodeResult;
  fail(failure: NodeFailure): NodeResult;
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface HttpClient {
  request(
    request: { method: HttpMethod; url: string; headers: Readonly<Record<string, string>>; body?: string },
    signal: AbortSignal,
  ): Promise<
    Result<
      { status: number; headers: Readonly<Record<string, string>>; bodyText: string },
      { kind: 'network' | 'timeout' | 'blocked'; detail: string }
    >
  >;
}

export interface EmailSender {
  send(
    credential: DecryptedCredential,
    message: { to: string; subject: string; body: string },
    options: { idempotencyKey: string; signal: AbortSignal },
  ): Promise<Result<{ messageId: string }, { detail: string; temporary: boolean }>>;
}

export interface HumanTaskService {
  create(
    task: {
      kind: 'task' | 'approval';
      title: string;
      description?: string;
      assignTo: string;
      dueAt?: string;
    },
    options: { idempotencyKey: string },
  ): Promise<Result<{ taskId: string }, NodeFailure>>;
}

export type NodeServices = {
  readonly http: HttpClient;
  readonly email: EmailSender;
  readonly tasks: HumanTaskService;
};

export type TriggerRegistration = { readonly kind: string; readonly data: JsonValue };

export interface WebhookAllocator {
  allocate(options: { method: HttpMethod }): Promise<{ endpointId: string; url: string }>;
  release(endpointId: string): Promise<void>;
}

export interface ScheduleRegistrar {
  register(rule: { cron: string; timezone: string }): Promise<{ scheduleId: string }>;
  unregister(scheduleId: string): Promise<void>;
}

export interface TriggerActivationContext<P> {
  readonly parameters: P;
  readonly webhooks: WebhookAllocator;
  readonly schedules: ScheduleRegistrar;
  readonly process: { readonly id: string; readonly timezone: string };
  readonly logger: NodeLogger;
}

export interface TriggerReceiveContext<P> {
  readonly parameters: P;
  readonly logger: NodeLogger;
  success(output: JsonValue): NodeResult;
  fail(failure: NodeFailure): NodeResult;
}

export type TriggerEvent =
  | { readonly kind: 'manual'; readonly payload: JsonValue }
  | {
      readonly kind: 'webhook';
      readonly method: HttpMethod;
      readonly body: JsonValue;
      readonly query: Readonly<Record<string, string>>;
      readonly safeHeaders: Readonly<Record<string, string>>;
    }
  | { readonly kind: 'schedule'; readonly scheduledAt: string };
