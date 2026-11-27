import { MAIN_PORT, type NodeId } from '@nodeinfinite/contracts';
import { Handle, Position } from '@xyflow/react';
import { Plus } from 'lucide-react';

import { t } from '../../../i18n/t';
import { cx } from '../../../shared/dom';
import { inputHandleId, outputHandleId, type CanvasPort } from './flow-canvas-adapter';

/** Texto de un puerto para el usuario: su etiqueta, «Error» o «Salida que ya no existe». */
export function portDisplayLabel(port: CanvasPort, side: 'input' | 'output'): string {
  if (port.origin === 'ghost')
    return side === 'input' ? t('flowEditor.port.ghostInput') : t('flowEditor.port.ghostOutput');
  if (port.origin === 'error') return t('flowEditor.port.error');
  if (port.label !== undefined) return port.label;
  if (port.name !== MAIN_PORT) return port.name;
  return side === 'input' ? t('flowEditor.port.mainInput') : t('flowEditor.port.mainOutput');
}

function portClasses(port: CanvasPort): string {
  return cx(
    'nf-port',
    port.connected && 'nf-port-connected',
    port.origin === 'error' && 'nf-port-error',
    port.origin === 'ghost' && 'nf-port-ghost',
  );
}

type OutputHandlesProps = {
  nodeId: NodeId;
  nodeLabel: string;
  outputs: readonly CanvasPort[];
  selected: boolean;
  readOnly: boolean;
  onAddAfter: (nodeId: NodeId, port: string) => void;
};

/** Puntos de entrada (izquierda) y una fila por salida (derecha), con el «+» para agregar un nodo después. */
export function InputHandles({ nodeLabel, inputs }: { nodeLabel: string; inputs: readonly CanvasPort[] }) {
  return inputs.map((port, index) => (
    <Handle
      key={port.name}
      id={inputHandleId(port.name)}
      type="target"
      position={Position.Left}
      className={portClasses(port)}
      style={{ top: 30 + index * 24 }}
      aria-label={t('flowEditor.port.inputAriaLabel', {
        port: portDisplayLabel(port, 'input'),
        node: nodeLabel,
      })}
    />
  ));
}

export function OutputHandles({
  nodeId,
  nodeLabel,
  outputs,
  selected,
  readOnly,
  onAddAfter,
}: OutputHandlesProps) {
  if (outputs.length === 0) return null;
  const showLabels = outputs.length > 1;
  return (
    <div className="mt-2 flex flex-col">
      {outputs.map((port) => {
        const label = portDisplayLabel(port, 'output');
        const unnamed = !showLabels && port.origin === 'static' && port.label === undefined;
        const canAdd = !readOnly && port.origin !== 'ghost';
        return (
          <div key={port.name} className="relative -mr-3 flex h-6 items-center justify-end pr-3">
            {(showLabels || port.origin !== 'static') && (
              <span
                className={cx(
                  'nf-port-label truncate text-xs',
                  port.origin === 'error' || port.origin === 'ghost'
                    ? 'text-danger'
                    : 'text-muted-foreground',
                )}
              >
                {label}
              </span>
            )}
            <Handle
              id={outputHandleId(port.name)}
              type="source"
              position={Position.Right}
              className={portClasses(port)}
              aria-label={
                unnamed
                  ? t('flowEditor.port.singleOutputAriaLabel', { node: nodeLabel })
                  : t('flowEditor.port.outputAriaLabel', { port: label, node: nodeLabel })
              }
            />
            {canAdd && (
              <button
                type="button"
                tabIndex={selected ? 0 : -1}
                aria-label={
                  unnamed
                    ? t('flowEditor.port.addAfterSingle', { node: nodeLabel })
                    : t('flowEditor.port.addAfter', { node: nodeLabel, port: label })
                }
                className="nf-port-add nodrag nopan"
                onClick={(event) => {
                  event.stopPropagation();
                  onAddAfter(nodeId, port.name);
                }}
              >
                <Plus aria-hidden="true" size={12} strokeWidth={3} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
