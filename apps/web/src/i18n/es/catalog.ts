/** Carga del catálogo de nodos y búsqueda (docs/12 §9.7). */
export const catalogMessages = {
  'catalog.loading': 'Cargando el catálogo de nodos…',
  'catalog.error.title': 'No se pudo cargar el catálogo de nodos',
  'catalog.error.unavailable': 'No encontramos el catálogo. Probá de nuevo en un momento.',
  'catalog.error.invalid': 'El catálogo tiene {count} datos con una forma que no se reconoce.',
  'catalog.retry': 'Reintentar',
  'catalog.search.label': 'Buscar un tipo de nodo',
  'catalog.search.placeholder': 'Buscá qué tiene que hacer…',
  'catalog.search.empty': 'No hay nada que coincida con «{query}».',
  'catalog.search.suggested': 'Sugeridos',
} as const satisfies Record<`catalog.${string}`, string>;
