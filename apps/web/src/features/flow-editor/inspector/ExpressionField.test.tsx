// @vitest-environment jsdom
import '../../../test/dom-setup';

import {
  edgeIdSchema,
  nodeIdSchema,
  type FlowDefinition,
  type FlowNode,
  type JsonValue,
  type ParameterSchema,
} from '@nodeinfinite/contracts';
import { emptyFlowDefinition, validateFlow, type ScopeNode } from '@nodeinfinite/flow-rules';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { Field } from '../../../components/ui/Field';
import { ToastProvider } from '../../../components/ui/toast';
import { fixtureCatalogIndex } from '../../../test/fixtures/catalog';
import { pickerScope } from './data-picker-model';
import { ExpressionField } from './ExpressionField';
import { StringField } from './fields/StringField';
import type { ChipNodeLookup } from './ReferenceChips';

const TEXT: ParameterSchema = { type: 'string', title: 'Para', 'x-expression': true };

/** recibir_turno → reviso_agenda → confirmar → destino; aparte, suelto (no es ancestro). */
function flow(): FlowDefinition {
  const node = (id: string, key: string, type: string, label: string, y: number): FlowNode => ({
    id: nodeIdSchema.parse(id),
    key,
    type,
    typeVersion: 1,
    label,
    parameters: {},
    position: { x: 0, y },
  });
  const edge = (id: string, from: string, to: string) => ({
    id: edgeIdSchema.parse(id),
    source: { nodeId: nodeIdSchema.parse(from), port: 'main' },
    target: { nodeId: nodeIdSchema.parse(to), port: 'main' },
  });
  return {
    ...emptyFlowDefinition(),
    nodes: [
      node('n1', 'recibir_turno', 'core.manualTrigger', 'Recibir turno', 0),
      node('n2', 'reviso_agenda', 'core.wait', 'Reviso la agenda', 100),
      node('n3', 'confirmar', 'core.wait', 'Confirmar', 200),
      node('n4', 'destino', 'core.sendEmail', 'Destino', 300),
      node('n5', 'suelto', 'core.wait', 'Suelto', 400),
    ],
    edges: [edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3'), edge('e3', 'n3', 'n4')],
  };
}

function scope(): readonly ScopeNode[] {
  const definition = flow();
  const validation = validateFlow(definition, { catalog: fixtureCatalogIndex, mode: 'draft' });
  const base = pickerScope(definition, nodeIdSchema.parse('n4'), fixtureCatalogIndex, validation.ancestry);
  // El disparador manual no declara su salida: para el selector le damos una con email.
  return base.map((node) =>
    node.key === 'recibir_turno'
      ? { ...node, outputShape: { type: 'object', properties: { email: { type: 'string', title: 'Email' } } } }
      : node,
  );
}

const lookupNode: ChipNodeLookup = (key) =>
  key === 'recibir_turno' ? { label: 'Recibir turno', category: 'trigger', icon: 'hand' } : undefined;

function Host({ initial, onValue }: { initial: JsonValue | undefined; onValue: (value: JsonValue | undefined) => void }) {
  const [value, setValue] = useState<JsonValue | undefined>(initial);
  const commit = (next: JsonValue | undefined) => {
    setValue(next);
    onValue(next);
    return true;
  };
  return (
    <Field id="to" label="Para">
      {(fieldProps) => (
        <ExpressionField
          fieldProps={fieldProps}
          fieldLabel="Para"
          schema={TEXT}
          value={value}
          scope={scope()}
          lookupNode={lookupNode}
          readOnly={false}
          onCommit={commit}
          renderFixed={(fixedProps) => (
            <StringField
              fieldProps={fixedProps}
              schema={{ type: 'string' }}
              widget="text"
              value={value}
              readOnly={false}
              onCommit={commit}
            />
          )}
        />
      )}
    </Field>
  );
}

function setup(initial: JsonValue | undefined) {
  const values: (JsonValue | undefined)[] = [];
  render(
    <ToastProvider>
      <Host initial={initial} onValue={(value) => values.push(value)} />
    </ToastProvider>,
  );
  return { values, last: () => values.at(-1) };
}

const modeGroup = () => screen.getByRole('radiogroup', { name: 'Modo de «Para»' });

describe('ExpressionField', () => {
  it('Fijo → Expresión conserva el texto, y de vuelta con interpolaciones avisa con «Deshacer»', async () => {
    const user = userEvent.setup();
    const { last } = setup('Hola');
    await user.click(within(modeGroup()).getByRole('radio', { name: 'Expresión' }));
    expect(last()).toEqual({ $expr: 'Hola' });
    const editor = screen.getByRole('textbox', { name: 'Para' });
    expect(editor.tagName).toBe('TEXTAREA');

    fireEvent.change(editor, { target: { value: 'Hola {{ nodes.recibir_turno.output.email }}' } });
    fireEvent.blur(editor);
    expect(last()).toEqual({ $expr: 'Hola {{ nodes.recibir_turno.output.email }}' });

    await user.click(within(modeGroup()).getByRole('radio', { name: 'Fijo' }));
    expect(last()).toBeUndefined();
    expect(screen.getByText('Se quitó la expresión')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Deshacer' }));
    expect(last()).toEqual({ $expr: 'Hola {{ nodes.recibir_turno.output.email }}' });
    expect(screen.getByRole('textbox', { name: 'Para' }).tagName).toBe('TEXTAREA');
  });

  it('sin interpolaciones, Expresión → Fijo vuelve a ser texto sin aviso', async () => {
    const user = userEvent.setup();
    const { last } = setup({ $expr: 'Buen día' });
    await user.click(within(modeGroup()).getByRole('radio', { name: 'Fijo' }));
    expect(last()).toBe('Buen día');
    expect(screen.queryByText('Se quitó la expresión')).toBeNull();
    expect((screen.getByRole('textbox', { name: 'Para' }) as HTMLInputElement).value).toBe('Buen día');
  });

  it('al escribir {{ nodes. ofrece solo los ancestros, del más cercano al más lejano', () => {
    setup({ $expr: '' });
    const editor = screen.getByRole('textbox', { name: 'Para' });
    fireEvent.change(editor, { target: { value: '{{ nodes.' } });
    const list = screen.getByRole('listbox', { name: 'Sugerencias para «Para»' });
    const labels = within(list)
      .getAllByRole('option')
      .map((option) => option.querySelector('.font-mono')?.textContent);
    expect(labels).toEqual(['Confirmar', 'Reviso la agenda', 'Recibir turno']);
    expect(editor.getAttribute('aria-activedescendant')).toBe(within(list).getAllByRole('option')[0]?.id);

    fireEvent.keyDown(editor, { key: 'ArrowDown' });
    fireEvent.keyDown(editor, { key: 'Enter' });
    expect((editor as HTMLTextAreaElement).value).toBe('{{ nodes.reviso_agenda');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('Esc cierra las sugerencias sin que el evento siga', () => {
    setup({ $expr: '' });
    const editor = screen.getByRole('textbox', { name: 'Para' });
    fireEvent.change(editor, { target: { value: '{{ ' } });
    expect(screen.getByRole('listbox')).toBeTruthy();
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    act(() => {
      editor.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('el selector de datos inserta {{ nodes.<key>.output.<campo> }} en el cursor', async () => {
    const user = userEvent.setup();
    const { last } = setup({ $expr: 'Hola  !' });
    const editor = screen.getByRole('textbox', { name: 'Para' }) as HTMLTextAreaElement;
    editor.focus();
    editor.setSelectionRange(5, 5);
    fireEvent.select(editor);

    await user.click(screen.getByRole('button', { name: 'Insertar dato' }));
    const tree = screen.getByRole('tree');
    expect(within(tree).getAllByRole('treeitem')).toHaveLength(3);
    await user.click(within(tree).getByRole('treeitem', { name: /Recibir turno/ }));
    await user.click(within(tree).getByRole('treeitem', { name: /Email/ }));

    expect(last()).toEqual({ $expr: 'Hola {{ nodes.recibir_turno.output.email }} !' });
    expect(screen.queryByRole('tree')).toBeNull();
  });

  it('sin ancestros, el selector lo explica', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <Field id="x" label="Para">
          {(fieldProps) => (
            <ExpressionField
              fieldProps={fieldProps}
              fieldLabel="Para"
              schema={TEXT}
              value={{ $expr: '' }}
              scope={[]}
              lookupNode={lookupNode}
              readOnly={false}
              onCommit={() => true}
              renderFixed={() => null}
            />
          )}
        </Field>
      </ToastProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Insertar dato' }));
    expect(screen.getByText('Todavía no hay nodos antes de este. Conectá uno para usar sus datos.')).toBeTruthy();
  });

  it('los chips muestran «Email · de «Recibir turno»» y marcan los nodos desconocidos', () => {
    setup({ $expr: '{{ nodes.recibir_turno.output.email }} y {{ nodes.otro.status }}' });
    const chips = screen.getByRole('list', { name: 'Datos que usa «Para»' });
    expect(within(chips).getByText('Email · de «Recibir turno»')).toBeTruthy();
    expect(within(chips).getByText('Nodo desconocido: otro')).toBeTruthy();
  });
});
