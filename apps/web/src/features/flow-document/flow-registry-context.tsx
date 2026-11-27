import { createContext, useContext, type ReactNode } from 'react';

import type { FlowDocumentRegistry } from './flow-registry';

const FlowRegistryContext = createContext<FlowDocumentRegistry | null>(null);

/** Da el registro de documentos de flujo a toda la pantalla de trabajo. Lo crea quien lo monta (HomeScreen). */
export function FlowRegistryProvider({
  registry,
  children,
}: {
  registry: FlowDocumentRegistry;
  children: ReactNode;
}) {
  return <FlowRegistryContext.Provider value={registry}>{children}</FlowRegistryContext.Provider>;
}

export function useFlowRegistry(): FlowDocumentRegistry {
  const registry = useContext(FlowRegistryContext);
  if (!registry) throw new Error('useFlowRegistry debe usarse dentro de <FlowRegistryProvider>');
  return registry;
}
