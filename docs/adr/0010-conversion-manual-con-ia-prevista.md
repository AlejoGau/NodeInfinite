# ADR-0010: Conversión manual de elementos en nodos, con IA prevista

- **Estado:** Aceptada
- **Fecha:** 2026-11-26

## Contexto

Convertir un elemento del tablero ("Recordatorio el día anterior") en nodos con lógica real es el momento clave del producto. Se puede hacer a mano (el técnico elige el tipo de nodo) o con ayuda de una IA que lea el tablero y proponga los nodos. La IA es atractiva, pero agrega costo, dependencia de un proveedor y preguntas de privacidad, y necesita que el resto del sistema ya esté funcionando.

## Opciones consideradas

- **Solo manual,** sin IA en el horizonte: simple, pero deja afuera un diferencial claro.
- **Asistida por IA desde el inicio:** diferencial inmediato, pero suma riesgo y alcance al MVP.
- **Manual ahora, con la IA prevista en la arquitectura:** el MVP sale simple, y la IA se enchufa después sin rediseñar.

## Decisión

**Conversión manual en el MVP, con un punto de extensión para la IA.**

La conversión pasa por un puerto `ConversionSuggester`:

```ts
interface ConversionSuggester {
  suggest(ctx: TenantContext, input: {
    element: { text: string; kind: string };
    neighbors: { text: string; direction: 'incoming' | 'outgoing' }[];
    frameName?: string;
    catalog: NodeCatalogSummary;
  }): Promise<ConversionSuggestion[]>;
}

type ConversionSuggestion = {
  nodes: { type: string; label: string; parameters: Record<string, unknown> }[];
  edges: { from: number; to: number }[];   // índices dentro de nodes
  confidence: number;
  explanation: string;                     // en lenguaje de negocio
};
```

- **Implementación del MVP:** búsqueda en el catálogo por texto, usando las `keywords` de cada tipo de nodo.
- **Implementación futura:** un modelo de lenguaje que propone uno o varios nodos con parámetros iniciales, implementando el mismo puerto.

Reglas para cuando llegue la IA:

1. **Sugiere, nunca aplica.** Toda sugerencia la confirma una persona, y no se ejecuta nada al sugerir.
2. **Opcional por organización**, desactivada por defecto.
3. **Declarada:** qué datos se envían a qué proveedor está escrito en los términos y en la política de privacidad antes de habilitarla ([seguridad](../08-seguridad-y-multitenancy.md#principio-ningún-acceso-a-datos-de-clientes-sin-declarar)).
4. **Sin credenciales ni datos de ejecución** en lo que se envía: solo el texto y la estructura del tablero, y el catálogo.

## Consecuencias

**Positivas**
- El MVP no depende de un proveedor de IA ni de su costo.
- La IA se agrega implementando un puerto, sin tocar el editor ni el modelo.

**Negativas o costos**
- En el MVP, el técnico hace a mano un trabajo que después va a ser asistido.
