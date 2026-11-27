// @vitest-environment jsdom
import '../../test/dom-setup';

import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { Dialog } from './Dialog';
import { Field } from './Field';
import { Popover } from './Popover';
import { SearchableList } from './SearchableList';
import { SegmentedControl } from './SegmentedControl';
import { Tabs } from './Tabs';
import { TextInput } from './TextInput';

/** El texto de los elementos de aria-describedby, en orden. */
function descriptionOf(element: HTMLElement): string {
  return (element.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .filter(Boolean)
    .join(' ');
}

function DialogHarness() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Abrir
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Renombrar"
        size="sm"
        footer={<button type="button">Guardar</button>}
      >
        <TextInput aria-label="Nombre" value={name} onChange={setName} />
      </Dialog>
    </>
  );
}

describe('Dialog', () => {
  it('atrapa el foco, cierra con Esc y devuelve el foco a quien lo abrió', async () => {
    const user = userEvent.setup();
    render(<DialogHarness />);
    const opener = screen.getByRole('button', { name: 'Abrir' });
    await user.click(opener);

    const dialog = screen.getByRole('dialog', { name: 'Renombrar' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.parentElement?.parentElement).toBe(document.body);
    const close = screen.getByRole('button', { name: 'Cerrar' });
    expect(document.activeElement).toBe(close);

    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Nombre' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Guardar' }));
    await user.tab();
    expect(document.activeElement).toBe(close);
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Guardar' }));

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
});

function PopoverHarness({ onClose }: { onClose: () => void }) {
  const anchorRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(true);
  return (
    <>
      <button ref={anchorRef} type="button">
        Ancla
      </button>
      <p>Afuera</p>
      <Popover
        anchorRef={anchorRef}
        open={open}
        placement="bottom-start"
        labelledBy="popover-title"
        onClose={() => {
          onClose();
          setOpen(false);
        }}
      >
        <h3 id="popover-title">Pedido</h3>
        <button type="button">Adentro</button>
      </Popover>
    </>
  );
}

describe('Popover', () => {
  it('un clic adentro no lo cierra; un clic afuera sí', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<PopoverHarness onClose={onClose} />);
    expect(screen.getByRole('dialog', { name: 'Pedido' })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Adentro' }));

    await user.click(screen.getByRole('button', { name: 'Adentro' }));
    expect(onClose).not.toHaveBeenCalled();

    await user.click(screen.getByText('Afuera'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Esc lo cierra y devuelve el foco al ancla', async () => {
    const user = userEvent.setup();
    render(<PopoverHarness onClose={() => {}} />);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Ancla' }));
  });
});

function TabsHarness() {
  const [selected, setSelected] = useState('problems');
  return (
    <Tabs
      label="Panel"
      selectedId={selected}
      onSelect={setSelected}
      tabs={[
        { id: 'problems', label: 'Problemas', badge: '3' },
        { id: 'pending', label: 'Pendientes', disabled: true },
        { id: 'steps', label: 'Lista de pasos' },
        { id: 'data', label: 'Datos' },
      ]}
      renderPanel={(id) => <p>Panel {id}</p>}
    />
  );
}

describe('Tabs', () => {
  it('se mueve con flechas (salteando las deshabilitadas), Home y End', async () => {
    const user = userEvent.setup();
    render(<TabsHarness />);
    const problems = screen.getByRole('tab', { name: /Problemas/ });
    expect(problems.getAttribute('aria-selected')).toBe('true');
    expect(problems.getAttribute('tabindex')).toBe('0');
    expect(screen.getByRole('tabpanel').textContent).toContain('Panel problems');

    problems.focus();
    await user.keyboard('{ArrowRight}');
    const steps = screen.getByRole('tab', { name: 'Lista de pasos' });
    expect(steps.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(steps);
    expect(screen.getByRole('tab', { name: 'Pendientes' }).getAttribute('tabindex')).toBe('-1');

    await user.keyboard('{End}');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Datos' }));
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(problems);
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('tab', { name: 'Datos' }).getAttribute('aria-selected')).toBe('true');
    await user.keyboard('{Home}');
    expect(problems.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe(problems.id);
  });
});

function SegmentedHarness() {
  const [value, setValue] = useState<'board' | 'flow' | 'list'>('board');
  return (
    <SegmentedControl
      label="Vista"
      size="md"
      value={value}
      onChange={setValue}
      options={[
        { value: 'board', label: 'Negocio' },
        { value: 'list', label: 'Lista', disabled: true, disabledReason: 'Pronto' },
        { value: 'flow', label: 'Técnica' },
      ]}
    />
  );
}

describe('SegmentedControl', () => {
  it('responde a las flechas y actualiza aria-checked', async () => {
    const user = userEvent.setup();
    render(<SegmentedHarness />);
    expect(screen.getByRole('radiogroup', { name: 'Vista' })).toBeTruthy();
    const board = screen.getByRole('radio', { name: 'Negocio' });
    expect(board.getAttribute('aria-checked')).toBe('true');

    board.focus();
    await user.keyboard('{ArrowRight}');
    const flow = screen.getByRole('radio', { name: 'Técnica' });
    expect(flow.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(flow);
    expect(board.getAttribute('aria-checked')).toBe('false');

    await user.keyboard('{ArrowLeft}');
    expect(board.getAttribute('aria-checked')).toBe('true');

    const list = screen.getByRole('radio', { name: 'Lista' });
    expect(list.getAttribute('aria-disabled')).toBe('true');
    expect(descriptionOf(list)).toBe('Pronto');
    await user.click(list);
    expect(board.getAttribute('aria-checked')).toBe('true');
  });
});

type Item = { id: string; name: string; disabled?: boolean };

function ListHarness({ onSelect }: { onSelect: (item: Item) => void }) {
  const [query, setQuery] = useState('');
  const groups = [
    {
      id: 'actions',
      label: 'Acciones',
      items: [
        { id: 'email', name: 'Enviar email' },
        { id: 'http', name: 'Pedido HTTP', disabled: true },
      ],
    },
    { id: 'logic', label: 'Lógica', items: [{ id: 'condition', name: 'Condición' }] },
  ].map((group) => ({
    ...group,
    items: group.items.filter((item) => item.name.toLowerCase().includes(query.toLowerCase())),
  }));
  return (
    <SearchableList<Item>
      label="Tipos de nodo"
      placeholder="Buscar"
      query={query}
      onQueryChange={setQuery}
      groups={groups}
      getItemId={(item) => item.id}
      isItemDisabled={(item) => item.disabled === true}
      getDisabledReason={() => 'Necesita el servidor'}
      renderItem={(item) => item.name}
      onSelect={onSelect}
      emptyMessage="Sin resultados"
      autoFocus
    />
  );
}

describe('SearchableList', () => {
  it('se recorre con flechas, indica la activa con aria-activedescendant y elige con Enter', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<ListHarness onSelect={onSelect} />);
    const input = screen.getByRole('combobox', { name: 'Tipos de nodo' });
    expect(document.activeElement).toBe(input);

    const listbox = screen.getByRole('listbox', { name: 'Tipos de nodo' });
    expect(input.getAttribute('aria-controls')).toBe(listbox.id);
    expect(screen.getByRole('group', { name: 'Acciones' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Lógica' })).toBeTruthy();

    const activeName = () =>
      document.getElementById(input.getAttribute('aria-activedescendant') ?? '')?.textContent ?? '';
    expect(activeName()).toBe('Enviar email');

    await user.keyboard('{ArrowDown}');
    expect(activeName()).toContain('Pedido HTTP');
    expect(screen.getByRole('option', { name: /Pedido HTTP/ }).getAttribute('aria-disabled')).toBe('true');
    await user.keyboard('{Enter}');
    expect(onSelect).not.toHaveBeenCalled();

    await user.keyboard('{ArrowDown}');
    expect(activeName()).toBe('Condición');
    expect(screen.getByRole('option', { name: 'Condición' }).getAttribute('aria-selected')).toBe('true');
    await user.keyboard('{ArrowDown}');
    expect(activeName()).toBe('Enviar email');
    await user.keyboard('{ArrowUp}');
    await user.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledWith({ id: 'condition', name: 'Condición' });

    await user.type(input, 'zzz');
    expect(screen.getByText('Sin resultados')).toBeTruthy();
    expect(input.hasAttribute('aria-activedescendant')).toBe(false);
  });

  it('un clic elige', () => {
    const onSelect = vi.fn();
    render(<ListHarness onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('option', { name: 'Enviar email' }));
    expect(onSelect).toHaveBeenCalledWith({ id: 'email', name: 'Enviar email' });
  });
});

describe('Field', () => {
  it('conecta la etiqueta, el obligatorio, la ayuda y el error con el control', () => {
    render(
      <Field id="to" label="Para" required help="Un email" error="Falta el email">
        {(fieldProps) => <TextInput {...fieldProps} value="" onChange={() => {}} />}
      </Field>,
    );
    const input = screen.getByRole('textbox', { name: /^Para ?\(obligatorio\)$/ });
    expect((input as HTMLInputElement).required).toBe(true);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(descriptionOf(input)).toBe('Falta el email Un email');
  });
});
