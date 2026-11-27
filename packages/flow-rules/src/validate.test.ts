import type { FlowDefinition, FlowNode, JsonValue } from '@nodeinfinite/contracts';
import type * as Expressions from '@nodeinfinite/expressions';
import { analyzeTemplate } from '@nodeinfinite/expressions';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { emptyFlowDefinition } from './definition';
import type * as Parameters from './parameters';
import { validateParameters } from './parameters';
import {
  appointmentFlow,
  fixtureCatalogIndex,
  makeBinding,
  makeEdge,
  makeNode,
  nodeId,
  wait,
} from './test-fixtures';
import { createFlowValidator, validateFlow, validateFlowForPublish } from './validate';

// Espías sobre el análisis: envuelven la implementación real para contar cuántas veces se analiza cada nodo.
vi.mock('./parameters', async (importOriginal) => {
  const actual = await importOriginal<typeof Parameters>();
  return { ...actual, validateParameters: vi.fn(actual.validateParameters) };
});
vi.mock('@nodeinfinite/expressions', async (importOriginal) => {
  const actual = await importOriginal<typeof Expressions>();
  return { ...actual, analyzeTemplate: vi.fn(actual.analyzeTemplate) };
});

const options = { catalog: fixtureCatalogIndex, mode: 'draft' } as const;
const expr = (template: string) => ({ $expr: template });

/** Un flujo con problemas de todo tipo, para que el orden y los ids tengan algo que ordenar. */
function troubledFlow(): FlowDefinition {
  const base = appointmentFlow();
  return {
    ...base,
    nodes: [
      ...base.nodes,
      makeNode('suelto', wait, { label: '', parameters: { amount: 0 }, position: { x: 400, y: 100 } }),
      makeNode('otro', wait, { key: 'suelto', position: { x: 400, y: 100 } }),
      makeNode('usa', wait, {
        position: { x: 500, y: 500 },
        parameters: {
          amount: expr('{{ nodes.confirmar_turnos.output.messageId }} {{ nodes.suelto.output }} {{ foo() }}'),
        },
      }),
    ],
    edges: [
      ...base.edges,
      makeEdge('e5', 'confirmar_turno', 'usa'),
      makeEdge('e6', 'confirmar_turno', 'usa'),
      makeEdge('e7', 'usa', 'nada'),
      makeEdge('e8', 'usa', 'recibir_turno'),
    ],
    bindings: [...base.bindings, makeBinding('sticky_otro', ['confirmar_turno', 'borrado'])],
  };
}

/** PRNG determinista (mulberry32): las permutaciones no dependen de la corrida. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: readonly T[], next: () => number): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index--) {
    const other = Math.floor(next() * (index + 1));
    [copy[index], copy[other]] = [copy[other]!, copy[index]!];
  }
  return copy;
}

describe('validateFlow', () => {
  it('el flujo de turnos solo pide las credenciales en borrador', () => {
    const result = validateFlow(appointmentFlow(), options);
    expect(result.diagnostics.map((diagnostic) => [diagnostic.code, diagnostic.target])).toEqual([
      ['FLOW_CREDENTIAL_PENDING', { kind: 'node', nodeId: 'confirmar_turno' }],
      ['FLOW_CREDENTIAL_PENDING', { kind: 'node', nodeId: 'avisar_sin_lugar' }],
    ]);
    expect(result.errorCount).toBe(0);
    expect(result.warningCount).toBe(2);
  });

  it('20 permutaciones del mismo flujo dan diagnósticos idénticos', () => {
    const definition = troubledFlow();
    const reference = validateFlow(definition, options).diagnostics;
    expect(reference.length).toBeGreaterThan(10);
    const next = random(42);
    for (let run = 0; run < 20; run++) {
      const permuted: FlowDefinition = {
        ...definition,
        nodes: shuffle(definition.nodes, next),
        edges: shuffle(definition.edges, next),
        bindings: shuffle(definition.bindings, next),
      };
      expect(validateFlow(permuted, options).diagnostics).toEqual(reference);
    }
  });

  it('los ids son únicos y siguen el formato code|kind|objetivo|camino|tramo|n', () => {
    const { diagnostics } = validateFlow(troubledFlow(), options);
    const ids = diagnostics.map((diagnostic) => diagnostic.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('FLOW_CREDENTIAL_PENDING|node|confirmar_turno|||0');
    expect(ids).toContain('FLOW_EDGE_DUPLICATE|edge|e6|||0');
    expect(ids).toContain('FLOW_PARAMETER_TOO_SMALL|node|suelto|amount||0');
    expect(ids.some((id) => id.startsWith('FLOW_EXPRESSION_UNKNOWN_FUNCTION|node|usa|amount|'))).toBe(true);
  });

  it('ordena: flujo, nodos por posición, conexiones por id, vínculos por elementId', () => {
    const { diagnostics } = validateFlow(troubledFlow(), { ...options, ignoredEntries: 1 });
    const kinds = diagnostics.map((diagnostic) => diagnostic.target.kind);
    const firstOf = (kind: string) => kinds.indexOf(kind as never);
    expect(kinds[0]).toBe('flow');
    expect(firstOf('node')).toBeLessThan(firstOf('edge'));
    expect(firstOf('edge')).toBeLessThan(firstOf('binding'));
    const nodeOrder = [
      ...new Set(
        diagnostics.flatMap((diagnostic) =>
          diagnostic.target.kind === 'node' ? [diagnostic.target.nodeId] : [],
        ),
      ),
    ];
    // otro y suelto están en la misma posición: desempata el id.
    expect(nodeOrder).toEqual(['otro', 'suelto', 'confirmar_turno', 'avisar_sin_lugar', 'usa']);
  });

  it('no lanza con parámetros anidados de más (JSON.stringify agota la pila)', () => {
    let deep: JsonValue = 'x'.repeat(64_000);
    for (let level = 0; level < 20_000; level += 1) deep = [deep];
    const base = appointmentFlow();
    const definition = { ...base, nodes: [...base.nodes, makeNode('hondo', wait, { parameters: { deep } })] };

    const tooLarge = validateFlow(definition, options).diagnostics.find(
      (diagnostic) => diagnostic.code === 'FLOW_NODE_PARAMETERS_TOO_LARGE',
    );
    // {"deep": + 20 000 pares de corchetes + el texto entre comillas + }
    expect(tooLarge?.params).toEqual({ size: 8 + 40_000 + 64_002 + 1, max: 64_000 });
  });

  it('emptyFlowDefinition no tiene más problema que la falta de disparador', () => {
    const result = validateFlow(emptyFlowDefinition(), options);
    expect(result.diagnostics.map((diagnostic) => diagnostic.code)).toEqual(['FLOW_NO_TRIGGER']);
  });
});

describe('createFlowValidator', () => {
  beforeEach(() => {
    vi.mocked(validateParameters).mockClear();
    vi.mocked(analyzeTemplate).mockClear();
  });

  it('cambiar un nodo solo vuelve a analizar ese nodo', () => {
    const validator = createFlowValidator(options);
    const first = appointmentFlow();
    const firstResult = validator.validate(first);
    expect(vi.mocked(validateParameters)).toHaveBeenCalledTimes(first.nodes.length);
    vi.mocked(validateParameters).mockClear();
    vi.mocked(analyzeTemplate).mockClear();

    // Mismo flujo, otro objeto: los nodos son los mismos, así que no se analiza nada.
    expect(validator.validate({ ...first }).diagnostics).toEqual(firstResult.diagnostics);
    expect(vi.mocked(validateParameters)).not.toHaveBeenCalled();
    expect(vi.mocked(analyzeTemplate)).not.toHaveBeenCalled();

    // Un nodo nuevo con las mismas plantillas: se validan sus parámetros, sus parseos salen de la caché.
    const target = first.nodes.find((node) => node.id === nodeId('confirmar_turno'));
    if (target === undefined) throw new Error('falta el nodo');
    const relabeled: FlowNode = { ...target, label: 'Confirmar' };
    const second = { ...first, nodes: first.nodes.map((node) => (node === target ? relabeled : node)) };
    validator.validate(second);
    expect(vi.mocked(validateParameters)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(validateParameters)).toHaveBeenCalledWith(expect.anything(), relabeled.parameters);
    expect(vi.mocked(analyzeTemplate)).not.toHaveBeenCalled();
    vi.mocked(validateParameters).mockClear();

    // Una plantilla nueva: se analiza solo esa.
    const edited: FlowNode = {
      ...relabeled,
      parameters: { ...relabeled.parameters, body: expr('Chau {{ nodes.preparar_datos.output.cliente }}') },
    };
    const third = { ...second, nodes: second.nodes.map((node) => (node === relabeled ? edited : node)) };
    const thirdResult = validator.validate(third);
    expect(vi.mocked(validateParameters)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(analyzeTemplate)).toHaveBeenCalledTimes(1);
    expect(thirdResult.errorCount).toBe(0);
  });

  it('el grafo y las referencias se recalculan aunque los nodos no cambien', () => {
    const validator = createFlowValidator(options);
    const definition = appointmentFlow();
    expect(validator.validate(definition).errorCount).toBe(0);
    const withoutEdge = { ...definition, edges: definition.edges.filter((edge) => edge.id !== 'e2') };
    const codes = validator.validate(withoutEdge).diagnostics.map((diagnostic) => diagnostic.code);
    expect(codes).toContain('FLOW_EXPRESSION_NOT_ANCESTOR');
    expect(codes).toContain('FLOW_NODE_UNREACHABLE');
  });

  it('acepta board e ignoredEntries por llamada', () => {
    const validator = createFlowValidator(options);
    const result = validator.validate(appointmentFlow(), { ignoredEntries: 3 });
    expect(result.flowLevel.map((diagnostic) => diagnostic.params)).toEqual([{ count: 3 }]);
  });
});

describe('validateFlowForPublish', () => {
  const credentialFor = (definition: FlowDefinition, credential: string): FlowDefinition => ({
    ...definition,
    nodes: definition.nodes.map((node) =>
      node.type === 'core.sendEmail' ? { ...node, credentials: { smtp: credential } } : node,
    ),
  });

  it('las advertencias no bloquean', () => {
    const definition = credentialFor(appointmentFlow(), 'smtp_1');
    const withWarning = {
      ...definition,
      nodes: definition.nodes.map((node) => ({ ...node, label: node.id === 'hay_lugar' ? '' : node.label })),
    };
    const result = validateFlowForPublish(withWarning, {
      ...options,
      credentials: { exists: (id) => id === 'smtp_1' },
    });
    expect(result).toEqual({ ok: true, value: withWarning });
  });

  it('valida en modo publish: las credenciales que faltan son errores', () => {
    const result = validateFlowForPublish(appointmentFlow(), {
      ...options,
      credentials: { exists: () => true },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.map((diagnostic) => [diagnostic.code, diagnostic.severity])).toEqual([
      ['FLOW_CREDENTIAL_MISSING', 'error'],
      ['FLOW_CREDENTIAL_MISSING', 'error'],
    ]);
  });

  it('una credencial que el lookup no conoce bloquea', () => {
    const result = validateFlowForPublish(credentialFor(appointmentFlow(), 'borrada'), {
      ...options,
      credentials: { exists: () => false },
    });
    expect(result.ok).toBe(false);
  });

  it('el error trae solo los diagnósticos que bloquean', () => {
    const definition = credentialFor(appointmentFlow(), 'smtp_1');
    const broken = { ...definition, edges: [...definition.edges, makeEdge('e9', 'hay_lugar', 'nada')] };
    const result = validateFlowForPublish(broken, { ...options, credentials: { exists: () => true } });
    expect(!result.ok && result.error.map((diagnostic) => diagnostic.code)).toEqual([
      'FLOW_EDGE_UNKNOWN_NODE',
    ]);
  });
});
