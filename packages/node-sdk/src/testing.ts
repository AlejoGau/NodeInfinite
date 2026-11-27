import { err, ok, type JsonValue } from '@nodeinfinite/contracts';

import type {
  DecryptedCredential,
  EmailSender,
  HttpClient,
  HttpMethod,
  HumanTaskService,
  IncomingData,
  NodeExecutionContext,
  NodeFailure,
  NodeLogger,
  NodeResult,
  NodeServices,
  ScheduleRegistrar,
  TriggerActivationContext,
  TriggerReceiveContext,
  WaitCondition,
  WebhookAllocator,
} from './context';
import { DEFAULT_MAX_DYNAMIC_PORTS, isDynamicPorts, type AnyNodeType } from './define-node';

/** Dobles para testear nodos sin red, sin base y sin reloj real (subpath `@nodeinfinite/node-sdk/testing`). */

export const TEST_NOW = new Date('2026-01-05T12:00:00.000Z');

export type TestLog = { readonly level: 'info' | 'warn' | 'error'; readonly message: string };

function createLogger(logs: TestLog[]): NodeLogger {
  return {
    info: (message) => logs.push({ level: 'info', message }),
    warn: (message) => logs.push({ level: 'warn', message }),
    error: (message) => logs.push({ level: 'error', message }),
  };
}

function notConfigured(service: keyof NodeServices): never {
  throw new Error(`El test no configuró services.${service}`);
}

const missingServices: NodeServices = {
  http: { request: async () => notConfigured('http') },
  email: { send: async () => notConfigured('email') },
  tasks: { create: async () => notConfigured('tasks') },
};

function successResult(output: JsonValue, ports: readonly string[] | undefined): NodeResult {
  return ports === undefined ? { kind: 'success', output } : { kind: 'success', output, ports: [...ports] };
}

export function createTestContext<P>(options: {
  parameters: P;
  input?: JsonValue;
  inputs?: IncomingData[];
  services?: Partial<NodeServices>;
  credentials?: Record<string, DecryptedCredential>;
  now?: Date;
  test?: boolean;
  timezone?: string;
}): NodeExecutionContext<P> & { readonly logs: readonly TestLog[] } {
  const logs: TestLog[] = [];
  const inputs = options.inputs ?? [];
  const credentials = options.credentials ?? {};
  const now = options.now ?? TEST_NOW;
  const onlyInput = inputs.length === 1 ? inputs[0]?.output : undefined;

  return {
    parameters: options.parameters,
    input: 'input' in options ? options.input : onlyInput,
    inputs,
    credentials: {
      get: async (name) => {
        const credential = Object.hasOwn(credentials, name) ? credentials[name] : undefined;
        if (credential) return ok(credential);
        return err({
          code: 'CREDENTIAL_MISSING',
          message: `El test no configuró la credencial "${name}".`,
          retryable: false,
        });
      },
    },
    services: { ...missingServices, ...options.services },
    logger: createLogger(logs),
    clock: { now: () => new Date(now.getTime()) },
    idempotencyKey: 'test-idempotency-key',
    execution: { id: 'test-execution', test: options.test ?? true, timezone: options.timezone ?? 'UTC' },
    signal: new AbortController().signal,
    success: (output, successOptions) => successResult(output, successOptions?.ports),
    wait: (condition: WaitCondition) => ({ kind: 'wait', condition }),
    fail: (failure: NodeFailure) => ({ kind: 'failure', failure }),
    logs,
  };
}

export type TriggerContextCall =
  | { readonly kind: 'allocate'; readonly method: HttpMethod }
  | { readonly kind: 'release'; readonly endpointId: string }
  | { readonly kind: 'register'; readonly cron: string; readonly timezone: string }
  | { readonly kind: 'unregister'; readonly scheduleId: string };

export function createTestTriggerContext<P>(options: {
  parameters: P;
  timezone?: string;
}): TriggerReceiveContext<P> &
  TriggerActivationContext<P> & {
    readonly calls: readonly TriggerContextCall[];
    readonly logs: readonly TestLog[];
  } {
  const calls: TriggerContextCall[] = [];
  const logs: TestLog[] = [];
  const webhooks: WebhookAllocator = {
    allocate: async ({ method }) => {
      calls.push({ kind: 'allocate', method });
      const endpointId = `endpoint-${calls.length}`;
      return { endpointId, url: `https://hooks.test/${endpointId}` };
    },
    release: async (endpointId) => {
      calls.push({ kind: 'release', endpointId });
    },
  };
  const schedules: ScheduleRegistrar = {
    register: async ({ cron, timezone }) => {
      calls.push({ kind: 'register', cron, timezone });
      return { scheduleId: `schedule-${calls.length}` };
    },
    unregister: async (scheduleId) => {
      calls.push({ kind: 'unregister', scheduleId });
    },
  };

  return {
    parameters: options.parameters,
    logger: createLogger(logs),
    webhooks,
    schedules,
    process: { id: 'test-process', timezone: options.timezone ?? 'UTC' },
    success: (output) => ({ kind: 'success', output }),
    fail: (failure) => ({ kind: 'failure', failure }),
    calls,
    logs,
  };
}

export type HttpFakeResponse =
  | {
      readonly status: number;
      readonly headers?: Readonly<Record<string, string>>;
      readonly bodyText?: string;
    }
  | { readonly failure: 'network' | 'timeout' | 'blocked'; readonly detail?: string };

export type HttpClientRequest = Parameters<HttpClient['request']>[0];

/** Devuelve las respuestas en orden, una por pedido. Sin más respuestas, lanza. */
export function fakeHttpClient(
  responses: readonly HttpFakeResponse[],
): HttpClient & { readonly requests: readonly HttpClientRequest[] } {
  const requests: HttpClientRequest[] = [];
  return {
    requests,
    request: async (request) => {
      const response = responses[requests.length];
      requests.push({ ...request, headers: { ...request.headers } });
      if (response === undefined)
        throw new Error(`fakeHttpClient no tiene respuesta para el pedido ${requests.length}.`);
      if ('failure' in response)
        return err({ kind: response.failure, detail: response.detail ?? response.failure });
      return ok({
        status: response.status,
        headers: { ...response.headers },
        bodyText: response.bodyText ?? '',
      });
    },
  };
}

export type SentEmail = {
  readonly credentialType: string;
  readonly message: { readonly to: string; readonly subject: string; readonly body: string };
  readonly idempotencyKey: string;
};

/** Registra cada intento (también los rechazados). Nunca guarda los datos de la credencial. */
export function fakeEmailSender(options?: {
  fail?: { temporary: boolean };
}): EmailSender & { readonly sent: readonly SentEmail[] } {
  const sent: SentEmail[] = [];
  return {
    sent,
    send: async (credential, message, sendOptions) => {
      sent.push({
        credentialType: credential.type,
        message: { ...message },
        idempotencyKey: sendOptions.idempotencyKey,
      });
      if (options?.fail)
        return err({ detail: 'El servidor de prueba rechazó el email.', temporary: options.fail.temporary });
      return ok({ messageId: `message-${sent.length}` });
    },
  };
}

export type CreatedTask = Parameters<HumanTaskService['create']>[0] & { readonly idempotencyKey: string };

export function fakeTaskService(): HumanTaskService & { readonly created: readonly CreatedTask[] } {
  const created: CreatedTask[] = [];
  return {
    created,
    create: async (task, options) => {
      created.push({ ...task, idempotencyKey: options.idempotencyKey });
      return ok({ taskId: `task-${created.length}` });
    },
  };
}

function isRecord(value: JsonValue | undefined): value is { [key: string]: JsonValue } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Las salidas declaradas para esos parámetros, sin "error" (el motor lo agrega con onError 'continue'). */
function declaredOutputs(
  definition: AnyNodeType,
  parameters: Readonly<Record<string, JsonValue>>,
): Set<string> {
  const { outputs } = definition;
  if (!isDynamicPorts(outputs)) return new Set(outputs.map((port) => port.name));

  const names = new Set<string>(
    [...(outputs.before ?? []), ...(outputs.after ?? [])].map((port) => port.name),
  );
  const items = Object.hasOwn(parameters, outputs.fromParameter)
    ? parameters[outputs.fromParameter]
    : undefined;
  const maxPorts = outputs.maxPorts ?? DEFAULT_MAX_DYNAMIC_PORTS;
  let dynamic = 0;
  for (const item of Array.isArray(items) ? items : []) {
    const name = isRecord(item) ? item[outputs.nameField] : undefined;
    if (typeof name !== 'string' || name === '' || dynamic >= maxPorts) continue;
    if (names.has(outputs.prefix + name)) continue;
    names.add(outputs.prefix + name);
    dynamic += 1;
  }
  return names;
}

/** Test de contrato de doc 06: los puertos que activa un resultado existen en las salidas declaradas para esos parámetros. */
export function undeclaredPorts(
  definition: AnyNodeType,
  parameters: Readonly<Record<string, JsonValue>>,
  result: NodeResult,
): readonly string[] {
  if (result.kind !== 'success') return [];
  const declared = declaredOutputs(definition, parameters);
  // Sin puertos, el flujo sigue por "main" (doc 06).
  const activated = result.ports ?? ['main'];
  return activated.filter((port) => !declared.has(port));
}
