import type { CatalogNodeType, ContentElement } from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';

import { fixtureCatalogIndex } from '../../../test/fixtures/catalog';
import { sticky } from '../../../test/fixtures/board';
import { createTestFlowStore } from '../../flow-document/testing';
import { placeForElement } from '../../flow-editor/model/placement';
import { convertElementToNode, firstLineOf } from './convert-element';

function sendEmail(): CatalogNodeType {
  const found = fixtureCatalogIndex.latest('core.sendEmail');
  if (!found) throw new Error('Falta core.sendEmail en el fixture');
  return found;
}

function element(text: string): ContentElement {
  return sticky('confirmo', text, 'process-1', 520);
}

describe('convertElementToNode', () => {
  it('usa la primera línea del texto como label y deriva la clave', () => {
    const store = createTestFlowStore();
    const result = convertElementToNode({
      store,
      element: element('  Le confirmo el horario  \nPor WhatsApp o por mail'),
      nodeType: sendEmail(),
    });
    expect(result.ok).toBe(true);
    const [node] = store.getSnapshot().definition.nodes;
    expect(node?.label).toBe('Le confirmo el horario');
    expect(node?.key).toBe('le_confirmo_el_horario');
    expect(node?.type).toBe('core.sendEmail');
  });

  it('un texto vacío usa el nombre del tipo; la primera línea no deja espacios', () => {
    expect(firstLineOf('\n  Hola \n chau')).toBe('Hola');
    const store = createTestFlowStore();
    convertElementToNode({ store, element: element('   '), nodeType: sendEmail() });
    expect(store.getSnapshot().definition.nodes[0]?.label).toBe('Enviar email');
  });

  it('ubica el nodo como estaba el elemento en su marco (× 1,25) y lo vincula', () => {
    const store = createTestFlowStore();
    const source = element('Le confirmo el horario');
    const result = convertElementToNode({ store, element: source, nodeType: sendEmail() });
    if (!result.ok) throw new Error('No convirtió');
    const snapshot = store.getSnapshot();
    expect(snapshot.nodesById.get(result.value.nodeId)?.position).toEqual(
      placeForElement(source.geometry, []),
    );
    expect(snapshot.bindingByElementId.get('confirmo')?.nodeIds).toEqual([result.value.nodeId]);
  });

  it('nodo y vínculo son un solo paso de deshacer de la superficie del tablero', () => {
    const store = createTestFlowStore();
    convertElementToNode({ store, element: element('Le confirmo el horario'), nodeType: sendEmail() });
    expect(store.getSnapshot().history.board.canUndo).toBe(true);
    expect(store.getSnapshot().history.flowEditor.canUndo).toBe(false);

    expect(store.undo('board')).toBe(true);
    const snapshot = store.getSnapshot();
    expect(snapshot.definition.nodes).toHaveLength(0);
    expect(snapshot.definition.bindings).toHaveLength(0);
    expect(snapshot.history.board.canUndo).toBe(false);
  });

  it('un elemento ya vinculado no se vuelve a convertir', () => {
    const store = createTestFlowStore();
    convertElementToNode({ store, element: element('Le confirmo el horario'), nodeType: sendEmail() });
    const again = convertElementToNode({ store, element: element('Otra vez'), nodeType: sendEmail() });
    expect(again.ok).toBe(false);
    expect(store.getSnapshot().definition.nodes).toHaveLength(1);
  });
});
