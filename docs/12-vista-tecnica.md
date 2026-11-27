# Vista técnica de nodos

Especificación de la iteración que construye la **vista técnica**: un flujo de nodos por proceso, editable en el navegador, con lenguaje de expresiones, inspector generado desde el schema, diagnósticos en vivo y conversión desde el tablero. Todo corre en el navegador (Yjs + IndexedDB); no hay backend.

- **Estado:** Propuesta. Las decisiones del §0 las confirma el responsable del producto antes de empezar.
- **Fecha:** 2026-11-26.
- **Idioma:** documentación y UI en español; código, archivos y claves de i18n en inglés. Los términos salen del [glosario](02-glosario.md).
- **Base:** propuesta B (arquitectura), con ideas de A (experiencia) y C (corrección), y con los problemas bloqueantes de la revisión resueltos (§1.3).

---

## 0. Decisiones que toma esta especificación

La especificación ya está escrita con la opción recomendada. Si se cambia alguna, la columna "Afecta" dice qué unidades de trabajo (§15) hay que reajustar.

| # | Decisión | Recomendación (lo que asume esta spec) | Alternativa y por qué no | Afecta |
|---|---|---|---|---|
| D1 | Dónde viven las reglas del flujo | Dos paquetes puros nuevos: `@nodeinfinite/flow-rules` (grafo, puertos, parámetros, claves, `validateFlow`, estado de los pasos) y `@nodeinfinite/flow-document` (cómo se lee y escribe el documento Yjs del flujo). Los usan el front ahora y el módulo `flow` del backend después. ADR-0015 en estado Propuesta. | Validar dentro de `apps/web`: el backend tendría que reescribirlo y el 422 de publicar podría no coincidir con los diagnósticos del editor. | U1, U3, U5 |
| D2 | Catálogo local sin depender de `execute` | `nodes-core` genera `catalog/node-types.json` con un test de snapshot de archivo. El front importa **solo** `@nodeinfinite/nodes-core/catalog.json`, con `import()` dinámico, detrás del puerto `NodeCatalogSource`. ESLint y un test de límites prohíben cualquier otro import de `nodes-core` y todo import de `node-sdk`. ADR-0015 enmienda la frase de docs/03 "el front no importa `nodes-core`" a "el front no importa código de `nodes-core`". | Cargarlo con `fetch` desde `public/`: cumple docs/03 a la letra, pero obliga a que un paquete escriba en la carpeta de la app y rompe el test de `HomeScreen`, que reemplaza `fetch`. Si el responsable del producto prefiere la letra de docs/03, se agrega un paso de build que copia el JSON como asset y solo cambia `localNodeCatalogSource`. | U1, U4, U5 |
| D3 | Cómo se guarda un parámetro con expresión | Valor etiquetado `{ "$expr": "Hola {{ nodes.recibir_turno.output.nombre }}" }`. Un texto fijo con `{{` sigue siendo texto, un número fijo sigue siendo número y el conmutador Fijo / Expresión es una propiedad del valor. ADR-0016. | Strings con `{{ }}`: ambiguo, y un campo numérico terminaría guardando texto. | U1, U2, U3, U7 |
| D4 | Dialecto de los parámetros | Subconjunto **cerrado** de JSON Schema 2020-12 más dos extensiones (`x-expression`, `x-ui`), validado con un schema Zod estricto en `contracts`. Formulario y validador cubren exactamente ese subconjunto. Sin Ajv. ADR-0016. | Ajv: valida mucho más de lo que el formulario sabe dibujar, así que lo validado y lo mostrado divergirían. | U1, U3, U4, U7 |
| D5 | Puerto `error` | No se declara en `outputs`. Aparece solo con `policy.onError === 'continue'` (docs/04). Corrige el boceto de doc 06. ADR-0016. | Declararlo siempre deja un puerto colgando en casi todos los nodos. | U3, U4, U6, U7 |
| D6 | Granularidad del documento Yjs | Cada nodo es un `Y.Map` y sus parámetros otro `Y.Map` (un valor por parámetro de primer nivel). Los vínculos se guardan con el **`elementId` como clave** del mapa, así "un elemento tiene como máximo un vínculo" es estructural también con conversiones concurrentes. | Nodo entero como JSON, como el tablero: mover y editar a la vez se pisan. | U1, U5 |
| D7 | Deshacer entre vistas | El documento del flujo lleva dos historias: la del editor técnico y la de lo hecho desde el tablero (convertir, vincular, desvincular). En la vista negocio, `Ctrl+Z` pasa por un `UndoCoordinator` que deshace lo último que hizo el usuario, en el tablero o en un flujo. | Una historia por documento: `Ctrl+Z` en el tablero no desharía una conversión (lo deshace el aviso), y eso contradice doc 11. | U5, U8 |
| D8 | Rutas | Router propio mínimo (`parseRoute`, `formatRoute`, `history.pushState`), sin dependencias, con las URLs de doc 11: `/p/:processId/board?element=` y `/p/:processId/flow?node=`. El hosting final necesita *fallback* de SPA (Vite ya lo da en dev y preview). | TanStack Router: una dependencia para dos rutas. | U5, U8 |
| D9 | Nodos de esta iteración | 12 tipos: los 10 de la Fase 1 del roadmap más Tarea humana y Aprobación, para que la categoría "Persona" exista al convertir. Quedan afuera Formulario (necesita `ingress`), Para cada (contenedor con `scope`) y Llamar a proceso (necesita la entidad Proceso). El contrato ya admite contenedores. | Los 15 de doc 06: tres no se podrían probar. | U4 |
| D10 | Teclado del lienzo técnico | Como doc 11: las flechas mueven la selección siguiendo las conexiones y `Shift` + flechas mueve el nodo 16 px. El tablero queda como hoy (las flechas mueven el elemento, comportamiento de xyflow) y se alinea en una iteración aparte. | Que la vista técnica copie al tablero: contradice doc 11 y obliga a editarlo. **El responsable del producto decide** si se alinea el tablero después o se aceptan semánticas distintas. | U6 |
| D11 | Credenciales | En borrador, una credencial requerida es una **advertencia** (`FLOW_CREDENTIAL_PENDING`: "llegan con el servidor"). En modo publicar es un **error** (`FLOW_CREDENTIAL_MISSING`). | Error siempre: un problema que hoy nadie puede resolver. | U3, U7 |
| D12 | Pedido de automatización | Campo opcional `automationRequest` en los elementos de contenido del tablero, como prevé docs/04. Se borra con el elemento y deshacer lo cubre sin código extra. | Un mapa aparte `automationRequests`: hay que limpiarlo a mano al borrar y deshacer. | U1, U5, U8 |
| D13 | Extensiones al contrato de doc 06 | `resume(ctx, resolution)` (cómo sigue un nodo después de una espera), `ctx.inputs` (Unir recibe varias ramas), `ctx.clock`, `readiness` (ADR-0011), `container` y `defaultPolicy`. | — | U4 |
| D14 | Sugerencias de conversión | Puerto `ConversionSuggester` de ADR-0010 (sin `TenantContext`, que lo agrega el backend al envolverlo), con una implementación por palabras clave en el front. La IA queda para después, sobre el mismo puerto. | — | U5, U8 |
| D15 | Vocabulario | La vista técnica dice "nodo"; la vista negocio dice "paso" y nunca "nodo" (doc 11), incluso en los diálogos que se abren desde el tablero. | Llamar "paso" a todo: borra la diferencia entre las dos vistas (ADR-0005). | U6, U7, U8 |
| D16 | Tema del lienzo técnico | La vista técnica sigue el tema claro u oscuro de la app (`forceColorMode={theme}` con `useTheme` compartido). El tablero sigue siempre claro. | Forzar claro y simular el oscuro con variables: frágil en Controls y MiniMap. | U1, U5, U6 |
| D17 | `createCatalogIndex` | Vive en `contracts`, junto al schema del catálogo, como `isFrame` vive junto al del tablero. Es un índice sin reglas. | En `flow-rules`: obligaría a esperar ese paquete para cargar el catálogo en el front. | U1 |

**Reglas para todas las unidades:** ninguna hace `git commit` ni `git push`, ninguna corre `npm install` ni toca `package.json` raíz ni `package-lock.json`. Cada una deja su parte lista y verificada; el commit lo pide el responsable del producto.

---

## 1. Enfoque

### 1.1 Cómo funciona

1. **El flujo es un documento, igual que el tablero.**
   - `process:<processId>:flow` es un `Y.Doc` guardado en IndexedDB como `nodeinfinite:process:<processId>:flow`. El `processId` es el id del marco (ADR-0014).
   - Se lee y se escribe solo a través de `FlowStore`, con la forma de `BoardStore`: suscripción compatible con `useSyncExternalStore`, todo lo leído validado con Zod y deshacer solo de los cambios propios.
   - Los vínculos viven en el documento del flujo (ADR-0006), así que convertir es **una** transacción: nodo y vínculo juntos.
2. **Tres capas, con las dependencias hacia adentro.**
   - **Forma** (`contracts`, Zod): `FlowDefinition`, el catálogo serializable, los diagnósticos como DTO y el dialecto de parámetros.
   - **Reglas puras:** `expressions` (el lenguaje), `flow-rules` (grafo, puertos, parámetros, claves, validación, estado de los pasos) y `flow-document` (lectura y escritura del documento Yjs). No usan React ni el DOM; el backend los importa tal cual.
   - **Documento vivo e interfaz** (`apps/web`): `FlowStore`, el editor y el tablero. Un componente muestra y delega.
3. **El catálogo es un dato.** `node-sdk` define el contrato, `nodes-core` implementa los nodos con su `execute`, y `buildCatalog` los proyecta a JSON con los parámetros como JSON Schema. El front consume ese JSON por el puerto `NodeCatalogSource`: hoy un archivo generado, mañana `GET /catalog/node-types`. El front nunca ve un `execute`.
4. **Una sola validación para los dos momentos.** `validateFlow` es pura: en modo `draft` da los diagnósticos en vivo; en modo `publish` es la que va a usar `PublishFlow`. Cada diagnóstico tiene un código estable (`FLOW_*`) y el front lo traduce.
5. **Escala.** Snapshot incremental que reutiliza los objetos que no cambiaron; validación incremental con caché por nodo y *debounce*; dibujo solo de lo visible y nivel de detalle reducido con zoom bajo; cada tarjeta se suscribe solo a sus diagnósticos. Objetivo: 500 nodos fluidos. Límite del documento: 1 000 nodos.

### 1.2 Lugares preparados (no se implementa la función; sí el lugar)

| Lugar | Qué queda |
|---|---|
| **Publicar** y **Probar** (barra superior) | Visibles con `aria-disabled="true"`. Publicar muestra la cantidad de errores. Al hacer clic, un aviso explica: "Probar y publicar van a estar disponibles cuando NodeInfinite tenga servidor." |
| Pestaña **Datos** del inspector | Estado vacío y la forma esperada de la salida (del `output` del catálogo) |
| **Credenciales** del inspector | Selector deshabilitado "Disponible con el servidor" y diagnóstico `FLOW_CREDENTIAL_PENDING` |
| `NodeCatalogSource` | `localNodeCatalogSource` ahora; `createHttpNodeCatalogSource(baseUrl)` después, sin tocar la UI |
| `FlowPersistenceFactory` | IndexedDB ahora; proveedor de Hocuspocus después |
| `validateFlowForPublish`, `CredentialLookup`, modo `publish` | Listos para el caso de uso `PublishFlow` |
| `ConversionSuggester` | Implementación por palabras clave; la IA implementa el mismo puerto |
| `deriveStepStatus` | Los seis estados de doc 05; hoy se alcanzan tres |
| `parentId`, raíz `loop`, `container`, `resume`, `readiness`, `activate`/`deactivate` | En el contrato; los usa el motor más adelante |

### 1.3 Problemas bloqueantes de la revisión y cómo se resuelven

| Problema | Resolución en esta spec |
|---|---|
| Tipos recursivos escritos a mano y anotados como `z.ZodType<T>` no compilan con `exactOptionalPropertyTypes` | Regla obligatoria: toda propiedad opcional de un tipo escrito a mano para un schema recursivo se declara `?: T \| undefined` (§3.5). Verificado con TypeScript 6 y Zod 4.6.7. |
| Unidades de una misma ola que dependen entre sí | Ninguna unidad consume código de otra de su ola (§15). `createCatalogIndex` va a `contracts` (D17); `instantiateNode` y `checkConnection` van a `flow-rules`; las mutaciones del inspector viven en el inspector. |
| Props nuevas de `BoardCanvas` antes de cablear `HomeScreen` | La misma unidad (U8) cambia `BoardCanvas`, `ElementToolbar`, `nodes.tsx` y `HomeScreen`. Todas las props nuevas son opcionales. |
| Un solo `ReactFlowProvider` para todo `HomeScreen` | Cada vista monta su propio `ReactFlowProvider`; la técnica, con `key={processId}` (§9.10). |
| `useTheme` es estado local de `TopBar` | `useTheme` pasa a ser un store compartido con la misma API (§9.6). El lienzo técnico usa `forceColorMode={theme}`. |
| `HomeScreen.test` reemplaza `fetch` | El catálogo se carga con `import()` del JSON y se inyecta por `NodeCatalogProvider`; los tests usan una fuente de prueba (§9.3). |
| La regla "una feature se usa por su `index.ts`" rompería el lint actual | Queda como convención, no como regla de ESLint (los imports actuales de `HomeScreen` no cambian). |
| El estado del paso no llega al lector de pantalla (el `ariaLabel` del nodo tapa el contenido) | `describeElement` suma el estado al nombre accesible del elemento (§10.13). |
| Falta la vista de lista de pasos | Pestaña "Lista de pasos" en el panel inferior (§10.7). |
| Teclado | Doc 11 en la vista técnica, con `disableKeyboardA11y` y manejo propio (§10.9). La diferencia con el tablero queda planteada (D10). |
| `Ctrl+Z` en el tablero tiene que deshacer una conversión | `UndoCoordinator` y dos historias por documento de flujo (D7, §9.6). |
| Una sola región `aria-live` por vista | Se reusa la de los avisos, con `announce()`; xyflow no agrega la suya porque `disableKeyboardA11y` la apaga (§9.6). |
| Lenguaje de negocio en los diálogos del tablero | "Tipo de paso nuevo" y "Usar pasos que ya existen"; nunca "nodo" (§10.13). |
| Acciones no disponibles con `disabled` nativo | Siempre `aria-disabled` y un aviso con la explicación al activarlas (§10.10). |
| docs/03 dice "el front no importa `nodes-core`" | ADR-0015 lo enmienda en estado Propuesta (D2), con la alternativa escrita. |
| El codec Yjs → `FlowDefinition` vivía en la app | Paquete compartido `@nodeinfinite/flow-document` (§4): el backend lee el documento igual que el front. |
| Alcance difuso del paquete de reglas | `flow-rules` tiene un alcance fijo (§6). La búsqueda del catálogo y el sugeridor por palabras clave quedan en el front; la resolución de expresiones en ejecución, en el futuro `engine`. |
| `domain/` importando paquetes puros cambia docs/09 | ADR-0015 lo propone; queda en Propuesta. |
| `$expr` cambia el contrato de docs/04 y doc 06 | ADR-0016. |
| Códigos sin prefijo de módulo | Todos los diagnósticos empiezan con `FLOW_` (docs/09). |
| ADR-0006 sigue "requiere decisión" | Esta iteración refuerza la opción B (Yjs). El puerto `FlowPersistenceFactory` mantiene la decisión reversible, como con `BoardStore`. Se le avisa al responsable del producto al terminar. |

---

## 2. Paquetes y límites

```mermaid
flowchart LR
  contracts["@nodeinfinite/contracts<br/>Zod: tablero, flujo, catálogo,<br/>diagnósticos, dialecto"]
  expressions["@nodeinfinite/expressions<br/>parser, evaluador, análisis,<br/>renombre, autocompletado<br/>(sin dependencias)"]
  fdoc["@nodeinfinite/flow-document (nuevo)<br/>layout y codec del Y.Doc"]
  rules["@nodeinfinite/flow-rules (nuevo)<br/>grafo, puertos, parámetros,<br/>claves, validateFlow, pasos"]
  sdk["@nodeinfinite/node-sdk (nuevo)<br/>defineNode, contexto,<br/>buildCatalog, NodeRegistry"]
  core["@nodeinfinite/nodes-core (nuevo)<br/>12 nodos + catalog/node-types.json"]
  web["apps/web"]
  fdoc --> contracts
  rules --> contracts
  rules --> expressions
  sdk --> contracts
  core --> sdk
  core --> contracts
  core -. "devDependency: test de contrato" .-> expressions
  web --> contracts
  web --> expressions
  web --> fdoc
  web --> rules
  web -. "solo catalog.json" .-> core
```

| Paquete | Qué expone (`src/index.ts`) | Depende de | Prohibido |
|---|---|---|---|
| `contracts` (existe) | Lo actual más `json`, `result`, `flow`, `diagnostics`, `parameter-schema`, `node-catalog`, `catalog-index` y `automationRequest` en `board` | `zod` | Importar otro paquete interno |
| `expressions` (nuevo) | §5 | Nada | DOM, APIs de Node, `eval`, `Function`, `zod`, `@nodeinfinite/*` |
| `flow-document` (nuevo) | §4 | `contracts`, `yjs` | React, DOM, `y-indexeddb` |
| `flow-rules` (nuevo) | §6 | `contracts`, `expressions` | React, Yjs, DOM, `eval` |
| `node-sdk` (nuevo) | §7; el subpath `./testing` expone `createTestContext` y los dobles | `contracts`, `zod` | Importar nodos concretos |
| `nodes-core` (nuevo) | `coreNodeTypes` y cada nodo; el subpath `./catalog.json` expone el catálogo generado | `node-sdk`, `contracts` (y `expressions` solo en tests) | Base de datos, `fs`, `process.env`, `fetch` directo |
| `apps/web` | — | `contracts`, `expressions`, `flow-document`, `flow-rules`, `nodes-core/catalog.json` | Código de `nodes-core` y de `node-sdk` |

Cada paquete nuevo se resuelve con `"exports": { ".": "./src/index.ts" }`, se declara como dependencia `"*"` y tiene los scripts `typecheck` (`tsc -p tsconfig.json`) y `test` (`vitest run --passWithNoTests`). Su `tsconfig.json` es igual al de `contracts`. Los `package.json` exactos están en §15.1 (los crea el orquestador antes de la primera ola).

### 2.1 Reglas de ESLint (U1 las escribe en `eslint.config.js`)

```js
import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const SERVER_ONLY = 'El front no importa código de nodos: usa el catálogo como dato (docs/12 §2).';
const PURE = 'Este paquete es puro: lo comparten front y back (docs/12 §2).';
const BASE_RESTRICTED = ['react', 'react-dom', 'react/*', 'yjs', 'y-indexeddb', '@xyflow/*', 'node:*'];

export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', '**/.turbo/**', '**/coverage/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true }],
      'no-eval': 'error',
      'no-new-func': 'error',
      'no-implied-eval': 'error',
    },
  },
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', {
        paths: [
          { name: '@nodeinfinite/node-sdk', message: SERVER_ONLY },
          { name: '@nodeinfinite/nodes-core', message: SERVER_ONLY },
        ],
        patterns: [{
          group: ['@nodeinfinite/node-sdk/*', '@nodeinfinite/nodes-core/*', '!@nodeinfinite/nodes-core/catalog.json'],
          message: SERVER_ONLY,
        }],
      }],
    },
  },
  {
    files: ['packages/flow-rules/src/**/*.ts', 'packages/flow-document/src/**/*.ts'],
    rules: {
      'no-restricted-globals': ['error', 'window', 'document', 'localStorage', 'sessionStorage', 'fetch', 'navigator', 'XMLHttpRequest', 'Function'],
      'no-restricted-imports': ['error', { patterns: [{ group: BASE_RESTRICTED, message: PURE }] }],
    },
  },
  {
    // flow-document necesita yjs: se lo permite explícitamente.
    files: ['packages/flow-document/src/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ group: BASE_RESTRICTED.filter((name) => name !== 'yjs'), message: PURE }] }],
    },
  },
  {
    files: ['packages/expressions/src/**/*.ts'],
    rules: {
      'no-restricted-globals': ['error', 'window', 'document', 'localStorage', 'sessionStorage', 'fetch', 'navigator', 'XMLHttpRequest', 'Function'],
      'no-restricted-imports': ['error', { patterns: [{ group: [...BASE_RESTRICTED, 'zod', '@nodeinfinite/*'], message: PURE }] }],
    },
  },
  {
    files: ['**/*.test.{ts,tsx}'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
);
```

`no-restricted-imports` no ve los `import()` dinámicos, así que U5 agrega además un test de límites (`features/node-catalog/boundary.test.ts`) que recorre el código de `apps/web/src` con `import.meta.glob('/src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true })` y falla si encuentra `node-sdk` o un subpath de `nodes-core` distinto de `catalog.json`.

### 2.2 Features de `apps/web/src/features`

| Feature | Responsabilidad | Usa |
|---|---|---|
| `flow-document` (nueva) | `FlowStore` sobre el documento Yjs, registro de documentos con conteo de referencias, persistencia, hooks, aplicar arreglos de diagnósticos | `contracts`, `@nodeinfinite/flow-document`, `expressions`, `yjs`, `y-indexeddb` |
| `node-catalog` (nueva) | Puerto `NodeCatalogSource`, fuente local, carga, visuales de categoría (`CategoryTile`), búsqueda, sugeridor por palabras clave | `contracts` |
| `flow-editor` (nueva) | Vista técnica: servicio de validación, lienzo, paleta, conexiones, inspector, panel inferior, composición (`TechnicalView`) | `flow-document`, `node-catalog`, `flow-rules`, `expressions` |
| `board` (+ `conversion/`) | Tablero: estado de los pasos, pedidos de automatización, conversión | `flow-document`, `node-catalog`, `flow-rules`, la lista de tipos de `flow-editor` |
| `home` | Pantalla de trabajo: barra superior, rutas, cambio de vista, proveedores | Todo lo anterior |

---

## 3. Contratos (`packages/contracts`)

> **Regla para tipos recursivos.** Con `exactOptionalPropertyTypes`, todo tipo escrito a mano para un schema recursivo (`z.ZodType<T>`) declara sus propiedades opcionales como `?: T | undefined`, porque así las infiere Zod 4. Sin eso, la asignación no compila.

### 3.1 `src/json.ts`

```ts
import { z } from 'zod';

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

export const jsonPrimitiveSchema = z.union([z.string(), z.number().finite(), z.boolean(), z.null()]);
export const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([jsonPrimitiveSchema, z.array(jsonValueSchema), z.record(z.string(), jsonValueSchema)]),
);

export const MAX_EXPRESSION_TEMPLATE_LENGTH = 10_000;

/** Parámetro en modo Expresión (ADR-0016). `$expr` es una clave reservada. */
export const expressionValueSchema = z.strictObject({ $expr: z.string().max(MAX_EXPRESSION_TEMPLATE_LENGTH) });
export type ExpressionValue = z.infer<typeof expressionValueSchema>;

/** True solo para objetos con exactamente una clave `$expr` de tipo string. */
export function isExpressionValue(value: unknown): value is ExpressionValue {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  return keys.length === 1 && keys[0] === '$expr' && '$expr' in value && typeof value.$expr === 'string';
}

/** Camino dentro de un valor JSON: ["cases", 2, "equals"]. */
export type JsonPath = readonly (string | number)[];
/** Lee sin lanzar; `undefined` si el camino no existe. Solo propiedades propias. */
export function getJsonAtPath(value: JsonValue, path: JsonPath): JsonValue | undefined;
/** Devuelve una copia con el cambio (inmutable). `undefined` borra la clave o el ítem. Crea objetos intermedios si faltan. */
export function setJsonAtPath(value: JsonValue, path: JsonPath, next: JsonValue | undefined): JsonValue;
```

### 3.2 `src/result.ts`

```ts
/** Misma forma que apps/web/src/shared/result.ts: son compatibles por estructura. */
export type Result<T, E> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };
export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });
```

### 3.3 `src/flow.ts`

```ts
import { z } from 'zod';
import { jsonValueSchema } from './json';

export const FLOW_SCHEMA_VERSION = 1;
export const MAX_FLOW_NODES = 1000;
export const MAX_FLOW_EDGES = 4000;
export const MAX_BINDING_NODES = 50;
export const MAX_NODE_LABEL_LENGTH = 120;
export const MAX_NODE_KEY_LENGTH = 64;
/** Tamaño máximo de los parámetros de un nodo, en caracteres de JSON.stringify. */
export const MAX_NODE_PARAMETERS_JSON_LENGTH = 64_000;

/** snake_case: "recibir_turno". Lo verifica validateFlow, no el schema: un borrador puede ser inválido. */
export const NODE_KEY_PATTERN = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;
/** "<namespace>.<nombre>": "core.sendEmail". */
export const NODE_TYPE_PATTERN = /^[a-z][a-zA-Z0-9]*\.[a-z][a-zA-Z0-9]*$/;
/** "main", "true", "case:0190f1c2-…". */
export const PORT_NAME_PATTERN = /^[a-z][a-zA-Z0-9_:-]{0,79}$/;
export const MAIN_PORT = 'main';
/** Reservado: lo agrega onError 'continue'; ningún nodo lo declara (ADR-0016). */
export const ERROR_PORT = 'error';

const rawId = z.string().min(1).max(64);
export const nodeIdSchema = rawId.brand<'NodeId'>();
export const edgeIdSchema = rawId.brand<'EdgeId'>();
export const bindingIdSchema = rawId.brand<'BindingId'>();
export const processIdSchema = rawId.brand<'ProcessId'>();
export type NodeId = z.infer<typeof nodeIdSchema>;
export type EdgeId = z.infer<typeof edgeIdSchema>;
export type BindingId = z.infer<typeof bindingIdSchema>;
/** Hoy es el id del marco del tablero (ADR-0014). */
export type ProcessId = z.infer<typeof processIdSchema>;

export const flowPositionSchema = z.object({ x: z.number().finite(), y: z.number().finite() });
export type FlowPosition = z.infer<typeof flowPositionSchema>;

export const nodePolicySchema = z.object({
  retry: z
    .object({
      maxAttempts: z.int().min(1).max(10),
      backoff: z.enum(['fixed', 'exponential']),
      initialDelayMs: z.int().min(100).max(3_600_000),
    })
    .optional(),
  timeoutMs: z.int().min(1_000).max(86_400_000).optional(),
  onError: z.enum(['fail', 'continue']),
});
export type NodePolicy = z.infer<typeof nodePolicySchema>;

/**
 * Forma de un nodo. Permisiva en el contenido a propósito (clave vacía o mal formada, label vacío):
 * esas reglas las informa validateFlow. Lo que no cumple esta forma se ignora al leer.
 */
export const flowNodeSchema = z.object({
  id: nodeIdSchema,
  key: z.string().max(MAX_NODE_KEY_LENGTH),
  type: z.string().min(1).max(128),
  typeVersion: z.int().min(1),
  label: z.string().max(MAX_NODE_LABEL_LENGTH),
  parameters: z.record(z.string().min(1).max(64), jsonValueSchema),
  credentials: z.record(z.string(), z.string().min(1).max(64)).optional(),
  policy: nodePolicySchema.optional(),
  position: flowPositionSchema,
  parentId: nodeIdSchema.optional(),
  disabled: z.boolean().optional(),
});
export type FlowNode = z.infer<typeof flowNodeSchema>;

export const portRefSchema = z.object({ nodeId: nodeIdSchema, port: z.string().min(1).max(80) });
export type PortRef = z.infer<typeof portRefSchema>;

export const flowEdgeSchema = z.object({ id: edgeIdSchema, source: portRefSchema, target: portRefSchema });
export type FlowEdge = z.infer<typeof flowEdgeSchema>;

export const bindingSchema = z.object({
  id: bindingIdSchema,
  elementId: z.string().min(1).max(64),
  nodeIds: z.array(nodeIdSchema).min(1).max(MAX_BINDING_NODES),
});
export type Binding = z.infer<typeof bindingSchema>;

export const flowSettingsSchema = z.object({
  errorProcessId: processIdSchema.optional(),
  maxConcurrentExecutions: z.int().min(1).max(1000).optional(),
});
export type FlowSettings = z.infer<typeof flowSettingsSchema>;

export const flowMetaSchema = z.object({ schemaVersion: z.int().min(1), processId: processIdSchema });
export type FlowMeta = z.infer<typeof flowMetaSchema>;

/** Lo que se publica y se ejecuta. El borrador tiene la misma forma, sin la garantía de ser válido. */
export const flowDefinitionSchema = z.object({
  schemaVersion: z.literal(FLOW_SCHEMA_VERSION),
  nodes: z.array(flowNodeSchema).max(MAX_FLOW_NODES),
  edges: z.array(flowEdgeSchema).max(MAX_FLOW_EDGES),
  bindings: z.array(bindingSchema).max(MAX_FLOW_NODES),
  settings: flowSettingsSchema,
});
export type FlowDefinition = z.infer<typeof flowDefinitionSchema>;

/** Estados de un paso del tablero (doc 05). Hoy se alcanzan los tres primeros. */
export const STEP_STATUSES = [
  'documentation',
  'automationRequested',
  'inProgress',
  'automated',
  'waitingForPerson',
  'withProblems',
] as const;
export type StepStatus = (typeof STEP_STATUSES)[number];
```

### 3.4 `src/diagnostics.ts`

```ts
import { z } from 'zod';
import { edgeIdSchema, nodeIdSchema } from './flow';

export const DIAGNOSTIC_SEVERITIES = ['error', 'warning'] as const;
export type DiagnosticSeverity = (typeof DIAGNOSTIC_SEVERITIES)[number];

/** Severidad, objetivo, parámetros y mensaje de cada código: tabla del §6.9. */
export const FLOW_DIAGNOSTIC_CODES = [
  // flujo
  'FLOW_NO_TRIGGER', 'FLOW_TOO_MANY_NODES', 'FLOW_TOO_MANY_EDGES', 'FLOW_DOCUMENT_ENTRIES_IGNORED',
  // nodo
  'FLOW_NODE_KEY_INVALID', 'FLOW_NODE_KEY_DUPLICATE', 'FLOW_NODE_LABEL_EMPTY', 'FLOW_NODE_TYPE_UNKNOWN',
  'FLOW_NODE_TYPE_VERSION_UNKNOWN', 'FLOW_NODE_TYPE_OUTDATED', 'FLOW_NODE_PARENT_INVALID', 'FLOW_NODE_UNREACHABLE',
  'FLOW_NODE_PARAMETERS_TOO_LARGE',
  // conexión
  'FLOW_EDGE_UNKNOWN_NODE', 'FLOW_EDGE_UNKNOWN_PORT', 'FLOW_EDGE_SELF_LOOP', 'FLOW_EDGE_INTO_TRIGGER',
  'FLOW_EDGE_DUPLICATE', 'FLOW_CYCLE',
  // parámetros
  'FLOW_PARAMETER_REQUIRED', 'FLOW_PARAMETER_TYPE', 'FLOW_PARAMETER_ENUM', 'FLOW_PARAMETER_TOO_SHORT',
  'FLOW_PARAMETER_TOO_LONG', 'FLOW_PARAMETER_TOO_SMALL', 'FLOW_PARAMETER_TOO_LARGE', 'FLOW_PARAMETER_NOT_INTEGER',
  'FLOW_PARAMETER_FORMAT', 'FLOW_PARAMETER_PATTERN', 'FLOW_PARAMETER_TOO_FEW_ITEMS', 'FLOW_PARAMETER_TOO_MANY_ITEMS',
  'FLOW_PARAMETER_ITEM_ID', 'FLOW_PARAMETER_DUPLICATE_ITEM', 'FLOW_PARAMETER_UNKNOWN',
  'FLOW_PARAMETER_EXPRESSION_NOT_ALLOWED', 'FLOW_PARAMETER_LOOKS_LIKE_EXPRESSION', 'FLOW_PARAMETER_EXPRESSION_ALWAYS_TEXT',
  // credenciales
  'FLOW_CREDENTIAL_PENDING', 'FLOW_CREDENTIAL_MISSING',
  // expresiones
  'FLOW_EXPRESSION_SYNTAX', 'FLOW_EXPRESSION_LIMIT', 'FLOW_EXPRESSION_UNSUPPORTED_OPERATOR',
  'FLOW_EXPRESSION_UNKNOWN_FUNCTION', 'FLOW_EXPRESSION_ARGUMENT_COUNT', 'FLOW_EXPRESSION_ARGUMENT_TYPE',
  'FLOW_EXPRESSION_INVALID_TIMEZONE', 'FLOW_EXPRESSION_UNKNOWN_ROOT', 'FLOW_EXPRESSION_ROOT_NOT_AVAILABLE',
  'FLOW_EXPRESSION_UNKNOWN_CONTEXT_MEMBER', 'FLOW_EXPRESSION_DYNAMIC_REFERENCE', 'FLOW_EXPRESSION_NODE_MEMBER_UNKNOWN',
  'FLOW_EXPRESSION_UNKNOWN_NODE', 'FLOW_EXPRESSION_AMBIGUOUS_NODE', 'FLOW_EXPRESSION_SELF_REFERENCE',
  'FLOW_EXPRESSION_NOT_ANCESTOR', 'FLOW_EXPRESSION_MAYBE_MISSING', 'FLOW_EXPRESSION_REFERENCES_DISABLED',
  'FLOW_EXPRESSION_UNKNOWN_FIELD', 'FLOW_EXPRESSION_UNKNOWN_VARIABLE',
  // vínculos
  'FLOW_BINDING_ELEMENT_DUPLICATE', 'FLOW_BINDING_NODE_DUPLICATE', 'FLOW_BINDING_NODES_MISSING',
  'FLOW_BINDING_ELEMENT_MISSING', 'FLOW_BINDING_ELEMENT_OUTSIDE_PROCESS', 'FLOW_BINDING_ELEMENT_IS_FRAME',
] as const;
export type FlowDiagnosticCode = (typeof FLOW_DIAGNOSTIC_CODES)[number];

/** Igual a SYNTAX_REASONS de @nodeinfinite/expressions (test de consistencia en flow-rules). */
export const EXPRESSION_SYNTAX_REASONS = [
  'invalidCharacter', 'unterminatedString', 'invalidEscape', 'invalidNumber', 'unexpectedToken', 'unexpectedEnd',
  'unclosedInterpolation', 'emptyInterpolation', 'chainedComparison', 'callNotAllowed', 'trailingComma',
] as const;
export type ExpressionSyntaxReason = (typeof EXPRESSION_SYNTAX_REASONS)[number];

export const parameterPathSchema = z.array(z.union([z.string().max(128), z.int().min(0)])).max(32);
export type ParameterPath = z.infer<typeof parameterPathSchema>;
export const textSpanSchema = z.object({ start: z.int().min(0), end: z.int().min(0) });
export type TextSpan = z.infer<typeof textSpanSchema>;

export const diagnosticTargetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('flow') }),
  z.object({
    kind: z.literal('node'),
    nodeId: nodeIdSchema,
    parameterPath: parameterPathSchema.optional(),
    /** Tramo dentro de la plantilla, si el problema es de una expresión. */
    span: textSpanSchema.optional(),
  }),
  z.object({ kind: z.literal('edge'), edgeId: edgeIdSchema }),
  z.object({ kind: z.literal('binding'), elementId: z.string().min(1).max(64) }),
]);
export type DiagnosticTarget = z.infer<typeof diagnosticTargetSchema>;

/** Arreglo de un clic. Serializable: el 422 de publicar puede traerlo. */
export const diagnosticFixSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('removeEdge'), edgeId: edgeIdSchema }),
  z.object({ kind: z.literal('replaceReference'), nodeId: nodeIdSchema, parameterPath: parameterPathSchema, fromKey: z.string(), toKey: z.string() }),
  z.object({ kind: z.literal('convertToExpression'), nodeId: nodeIdSchema, parameterPath: parameterPathSchema }),
  z.object({ kind: z.literal('unbindElement'), elementId: z.string().min(1).max(64) }),
  z.object({ kind: z.literal('pruneBinding'), elementId: z.string().min(1).max(64) }),
  z.object({ kind: z.literal('editKey'), nodeId: nodeIdSchema }),
  z.object({ kind: z.literal('addTrigger') }),
]);
export type DiagnosticFix = z.infer<typeof diagnosticFixSchema>;

/** DTO compartido: lo produce validateFlow (front) y, más adelante, el 422 de publicar (back). */
export const flowDiagnosticSchema = z.object({
  /** Estable entre validaciones: sirve de key en React. */
  id: z.string(),
  code: z.enum(FLOW_DIAGNOSTIC_CODES),
  severity: z.enum(DIAGNOSTIC_SEVERITIES),
  target: diagnosticTargetSchema,
  /** Valores para el mensaje traducido ({ key: 'recibir_turno', min: 3 }). Nunca texto para el usuario. */
  params: z.record(z.string(), z.union([z.string(), z.number()])),
  fix: diagnosticFixSchema.optional(),
});
export type FlowDiagnostic = z.infer<typeof flowDiagnosticSchema>;
```

### 3.5 `src/parameter-schema.ts`: el dialecto de parámetros

El subconjunto que entienden el formulario y el validador. Es exactamente lo que emite `z.toJSONSchema` (Zod 4.6, `io: 'input'`) para los tipos que usan los nodos. Está verificado:

| Zod | JSON Schema emitido | En el dialecto |
|---|---|---|
| `z.string().min(1).max(60)` | `type: string`, `minLength`, `maxLength` | Sí |
| `z.email()` | `type: string`, `format: email` **y** `pattern` | Sí: si hay `format`, se valida el formato y se ignora `pattern` |
| `z.url()` | `format: uri` | Sí |
| `z.iso.datetime()` | `format: date-time` y `pattern` | Sí |
| `z.int()` | `type: integer` con `minimum` y `maximum` de entero seguro | Sí |
| `z.enum([...])`, `.default(x)` | `enum`, `default` (y el campo deja de ser requerido) | Sí |
| `z.unknown()` | `{}` (requerido si no es `.optional()`) | Sí: "cualquier valor" |
| `z.array(z.object(...))` | `type: array`, `items`, `minItems`, `maxItems` | Sí |
| raíz | agrega `$schema` | Se quita antes de parsear |
| `z.union([z.literal(...), ...])` | `anyOf` | **No**: usar `z.enum` |
| `z.json()` | un ciclo que `toJSONSchema` rechaza con `cycles: 'throw'` | **No**: usar `z.unknown()` |

```ts
import { z } from 'zod';
import { jsonPrimitiveSchema, jsonValueSchema, type JsonPrimitive, type JsonValue } from './json';

export const PARAMETER_WIDGETS = ['text', 'textarea', 'code', 'hidden', 'checkboxes', 'radio'] as const;
export type ParameterWidget = (typeof PARAMETER_WIDGETS)[number];
export const STRING_FORMATS = ['email', 'uri', 'date-time', 'date', 'time'] as const;
export type StringFormat = (typeof STRING_FORMATS)[number];

export type ShowWhen =
  | { field: string; in: JsonPrimitive[] }
  | { field: string; notIn: JsonPrimitive[] };

/** Pistas para el formulario. Los textos son datos del catálogo, no de la UI. */
export type ParameterUi = {
  widget?: ParameterWidget | undefined;
  placeholder?: string | undefined;
  /** Texto visible de cada valor de un enum. */
  enumLabels?: Record<string, string> | undefined;
  /** El campo se muestra (y se valida) solo si un hermano tiene uno de esos valores. */
  showWhen?: ShowWhen | undefined;
  /** Si se muestra, es obligatorio. El campo se declara opcional en Zod. */
  requiredWhenShown?: boolean | undefined;
  /** El formulario genera el valor al agregar un ítem (ids de los casos del Switch). */
  autoId?: boolean | undefined;
  /** En listas de objetos: el campo del ítem que no se puede repetir. */
  uniqueBy?: string | undefined;
  /** En listas de objetos: "Caso" se muestra como "Caso 1", "Caso 2"… */
  itemTitle?: string | undefined;
  /** En listas: texto del botón para agregar ("Agregar caso"). */
  addLabel?: string | undefined;
  /** Dentro de "Opciones avanzadas", plegado. */
  advanced?: boolean | undefined;
};

type ParameterSchemaBase = {
  title?: string | undefined;
  description?: string | undefined;
  'x-expression'?: boolean | undefined;
  'x-ui'?: ParameterUi | undefined;
};
export type StringParameterSchema = ParameterSchemaBase & {
  type: 'string';
  default?: string | undefined;
  enum?: string[] | undefined;
  minLength?: number | undefined;
  maxLength?: number | undefined;
  pattern?: string | undefined;
  format?: StringFormat | undefined;
};
export type NumberParameterSchema = ParameterSchemaBase & {
  type: 'number' | 'integer';
  default?: number | undefined;
  minimum?: number | undefined;
  maximum?: number | undefined;
  exclusiveMinimum?: number | undefined;
  exclusiveMaximum?: number | undefined;
};
export type BooleanParameterSchema = ParameterSchemaBase & { type: 'boolean'; default?: boolean | undefined };
export type ArrayParameterSchema = ParameterSchemaBase & {
  type: 'array';
  items: ParameterSchema;
  minItems?: number | undefined;
  maxItems?: number | undefined;
  default?: JsonValue[] | undefined;
};
export type ObjectParameterSchema = ParameterSchemaBase & {
  type: 'object';
  properties: Record<string, ParameterSchema>;
  required?: string[] | undefined;
  additionalProperties?: boolean | ParameterSchema | undefined;
  propertyNames?: { type: 'string' } | undefined;
  default?: Record<string, JsonValue> | undefined;
};
/** Cualquier valor JSON (z.unknown()). */
export type AnyParameterSchema = ParameterSchemaBase & { type?: undefined; default?: JsonValue | undefined };
export type ParameterSchema =
  | StringParameterSchema
  | NumberParameterSchema
  | BooleanParameterSchema
  | ArrayParameterSchema
  | ObjectParameterSchema
  | AnyParameterSchema;

const showWhenSchema = z.union([
  z.strictObject({ field: z.string().min(1), in: z.array(jsonPrimitiveSchema).min(1) }),
  z.strictObject({ field: z.string().min(1), notIn: z.array(jsonPrimitiveSchema).min(1) }),
]);
export const parameterUiSchema = z.strictObject({
  widget: z.enum(PARAMETER_WIDGETS).optional(),
  placeholder: z.string().max(120).optional(),
  enumLabels: z.record(z.string(), z.string().max(80)).optional(),
  showWhen: showWhenSchema.optional(),
  requiredWhenShown: z.boolean().optional(),
  autoId: z.boolean().optional(),
  uniqueBy: z.string().min(1).optional(),
  itemTitle: z.string().max(40).optional(),
  addLabel: z.string().max(40).optional(),
  advanced: z.boolean().optional(),
});

const base = {
  title: z.string().max(120).optional(),
  description: z.string().max(500).optional(),
  'x-expression': z.boolean().optional(),
  'x-ui': parameterUiSchema.optional(),
};
const count = z.int().min(0).max(100_000).optional();

export const objectParameterSchemaSchema: z.ZodType<ObjectParameterSchema> = z.lazy(() =>
  z.strictObject({
    ...base,
    type: z.literal('object'),
    properties: z.record(z.string(), parameterSchemaSchema),
    required: z.array(z.string()).optional(),
    additionalProperties: z.union([z.boolean(), parameterSchemaSchema]).optional(),
    propertyNames: z.strictObject({ type: z.literal('string') }).optional(),
    default: z.record(z.string(), jsonValueSchema).optional(),
  }),
);

/** Estricto a propósito: anyOf, oneOf, $ref, const y cualquier palabra clave fuera del subconjunto no parsean. */
export const parameterSchemaSchema: z.ZodType<ParameterSchema> = z.lazy(() =>
  z.union([
    z.strictObject({
      ...base,
      type: z.literal('string'),
      default: z.string().optional(),
      enum: z.array(z.string()).min(1).max(100).optional(),
      minLength: count,
      maxLength: count,
      pattern: z.string().max(2000).optional(),
      format: z.enum(STRING_FORMATS).optional(),
    }),
    z.strictObject({
      ...base,
      type: z.enum(['number', 'integer']),
      default: z.number().optional(),
      minimum: z.number().optional(),
      maximum: z.number().optional(),
      exclusiveMinimum: z.number().optional(),
      exclusiveMaximum: z.number().optional(),
    }),
    z.strictObject({ ...base, type: z.literal('boolean'), default: z.boolean().optional() }),
    z.strictObject({
      ...base,
      type: z.literal('array'),
      items: parameterSchemaSchema,
      minItems: count,
      maxItems: count,
      default: z.array(jsonValueSchema).optional(),
    }),
    objectParameterSchemaSchema,
    z.strictObject({ ...base, default: jsonValueSchema.optional() }),
  ]),
);
```

### 3.6 `src/node-catalog.ts`: el catálogo serializable

```ts
import { z } from 'zod';
import { NODE_TYPE_PATTERN, PORT_NAME_PATTERN, nodePolicySchema } from './flow';
import { objectParameterSchemaSchema, parameterSchemaSchema } from './parameter-schema';

export const NODE_CATEGORIES = ['trigger', 'action', 'logic', 'human', 'data', 'subprocess'] as const;
export type NodeCategory = (typeof NODE_CATEGORIES)[number];
export const SIDE_EFFECTS = ['none', 'idempotent', 'non-idempotent'] as const;
export type SideEffects = (typeof SIDE_EFFECTS)[number];
/** Íconos que el front conoce (nombres de Lucide). Uno desconocido se muestra con el ícono de su categoría. */
export const KNOWN_NODE_ICONS = [
  'hand', 'webhook', 'calendar-clock', 'git-branch', 'split', 'merge',
  'hourglass', 'user-check', 'badge-check', 'globe', 'mail', 'braces',
] as const;
export type KnownNodeIcon = (typeof KNOWN_NODE_ICONS)[number];
export const NODE_CATALOG_FORMAT_VERSION = 1;

export const catalogPortSchema = z.strictObject({
  name: z.string().regex(PORT_NAME_PATTERN),
  label: z.string().min(1).max(60).optional(),
});
export type CatalogPort = z.infer<typeof catalogPortSchema>;

export const portsDescriptorSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('static'), ports: z.array(catalogPortSchema).max(20) }),
  /** Una salida por ítem de una lista de parámetros (los casos del Switch): puerto = prefix + item[nameField]. */
  z.strictObject({
    kind: z.literal('fromParameter'),
    parameter: z.string().min(1),
    nameField: z.string().min(1),
    labelField: z.string().min(1),
    /** Si el label del ítem está vacío o es una expresión: "Caso {n}", con n desde 1. */
    fallbackLabel: z.string().min(1).max(60),
    prefix: z.string().regex(/^[a-z][a-z0-9_]*:$/),
    before: z.array(catalogPortSchema).max(10),
    after: z.array(catalogPortSchema).max(10),
    maxPorts: z.int().min(1).max(50),
  }),
]);
export type PortsDescriptor = z.infer<typeof portsDescriptorSchema>;

export const outputShapeSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('static'), schema: parameterSchemaSchema }),
  /** Objeto con una propiedad por ítem de una lista (Definir campos). */
  z.strictObject({ kind: z.literal('fromParameter'), parameter: z.string().min(1), nameField: z.string().min(1) }),
]);
export type OutputShape = z.infer<typeof outputShapeSchema>;

export const credentialRequirementSchema = z.strictObject({
  name: z.string().regex(/^[a-z][a-zA-Z0-9]*$/),
  type: z.string().min(1).max(64),
  required: z.boolean(),
});
export type CredentialRequirement = z.infer<typeof credentialRequirementSchema>;

export const nodeDisplaySchema = z.strictObject({
  name: z.string().min(1).max(60),
  description: z.string().min(1).max(240),
  icon: z.string().min(1).max(40),
  keywords: z.array(z.string().min(1).max(40)).min(1).max(40),
  /** Plantilla del lenguaje de expresiones; solo puede usar la raíz `parameters`. */
  businessSummary: z.string().min(1).max(240),
});
export type NodeDisplay = z.infer<typeof nodeDisplaySchema>;

export const catalogNodeTypeSchema = z.strictObject({
  type: z.string().regex(NODE_TYPE_PATTERN),
  version: z.int().min(1),
  category: z.enum(NODE_CATEGORIES),
  display: nodeDisplaySchema,
  credentials: z.array(credentialRequirementSchema).max(10),
  parameters: objectParameterSchemaSchema,
  inputs: portsDescriptorSchema,
  outputs: portsDescriptorSchema,
  output: outputShapeSchema.optional(),
  sideEffects: z.enum(SIDE_EFFECTS),
  defaultPolicy: nodePolicySchema.optional(),
  /** Nodo contenedor ("Para cada"). Ninguno lo es en esta iteración. */
  container: z.boolean(),
  /** Si con onError 'continue' agrega la salida "error". False en los disparadores. */
  supportsErrorPort: z.boolean(),
});
export type CatalogNodeType = z.infer<typeof catalogNodeTypeSchema>;

export const nodeCatalogSchema = z.strictObject({
  formatVersion: z.literal(NODE_CATALOG_FORMAT_VERSION),
  /** Hash estable del contenido: clave de caché (doc 06). */
  hash: z.string().min(1).max(128),
  nodeTypes: z.array(catalogNodeTypeSchema).max(2000),
});
export type NodeCatalog = z.infer<typeof nodeCatalogSchema>;
```

### 3.7 `src/catalog-index.ts`

```ts
import { NODE_CATEGORIES, type CatalogNodeType, type NodeCatalog, type NodeCategory } from './node-catalog';

export interface CatalogLookup {
  getNodeType(type: string, version: number): CatalogNodeType | undefined;
}
export interface CatalogIndex extends CatalogLookup {
  readonly hash: string;
  /** La versión más alta de un tipo. */
  latest(type: string): CatalogNodeType | undefined;
  /** Solo la última versión de cada tipo, en el orden del catálogo: lo que se ofrece para agregar. */
  listLatest(): readonly CatalogNodeType[];
  /** listLatest agrupado, en el orden de NODE_CATEGORIES; incluye las categorías vacías. */
  byCategory(): ReadonlyMap<NodeCategory, readonly CatalogNodeType[]>;
}
/** Sin reglas: solo índices calculados una vez. */
export function createCatalogIndex(catalog: NodeCatalog): CatalogIndex;
```

### 3.8 `src/board.ts`: pedido de automatización

```ts
export const MAX_AUTOMATION_NOTE_LENGTH = 500;
/** Pedido de automatización (doc 05). Lo pone el negocio; queda resuelto cuando el elemento se vincula. */
export const automationRequestSchema = z.object({
  note: z.string().max(MAX_AUTOMATION_NOTE_LENGTH).optional(),
  requestedAt: z.iso.datetime(),
});
export type AutomationRequest = z.infer<typeof automationRequestSchema>;

// contentElementBase suma: automationRequest: automationRequestSchema.optional()
```

`BOARD_SCHEMA_VERSION` sigue en 1, porque el campo es opcional y aditivo. El pedido nunca se marca como "resuelto": se calcula, porque un elemento vinculado gana sobre su pedido.

`src/index.ts` reexporta `json`, `result`, `flow`, `diagnostics`, `parameter-schema`, `node-catalog` y `catalog-index`, además de lo que ya exporta.

---

## 4. Documento Yjs del flujo (`@nodeinfinite/flow-document`)

El layout del documento y cómo se lee y se escribe. Lo usan `FlowStore` (front) y, más adelante, el `collab-draft-reader` del backend: los dos leen exactamente lo mismo.

### 4.1 Estructura

```
Y.Doc  (IndexedDB: "nodeinfinite:process:<processId>:flow")
├── meta      Y.Map<unknown>          { schemaVersion: 1, processId }
├── nodes     Y.Map<Y.Map<unknown>>   nodeId → Y.Map {
│                 id, key, type, typeVersion, label,
│                 position: { x, y }               (valor plano: x e y viajan juntos)
│                 policy?: NodePolicy              (valor plano)
│                 credentials?: Record<string,id>  (valor plano)
│                 parentId?, disabled?,
│                 parameters: Y.Map<JsonValue>     (parámetro de primer nivel → valor JSON)
│             }
├── edges     Y.Map<FlowEdge>         edgeId → FlowEdge     (inmutable: se crea o se borra)
├── bindings  Y.Map<Binding>          elementId → Binding   (la clave es el elementId)
└── settings  Y.Map<unknown>          errorProcessId?, maxConcurrentExecutions?
```

| Caso concurrente | Qué pasa |
|---|---|
| Uno mueve un nodo y otro edita uno de sus parámetros | Se conservan los dos cambios (son campos distintos del `Y.Map` del nodo) |
| Dos editan parámetros distintos del mismo nodo | Se conservan los dos |
| Dos editan el mismo parámetro de primer nivel (por ejemplo, la lista de casos) | Gana el último. Es un límite documentado |
| Dos convierten el mismo elemento | Queda **un** vínculo (misma clave). El otro nodo queda sin vincular, a la vista |
| Uno conecta hacia un nodo que otro borró | La conexión queda en el documento. `validateFlow` la informa (`FLOW_EDGE_UNKNOWN_NODE`, con "Quitar conexión") y el lienzo no la dibuja |
| Uno quita un caso del Switch mientras otro conecta su salida | La conexión apunta a un puerto que ya no existe: aparece un puerto fantasma en el lienzo y `FLOW_EDGE_UNKNOWN_PORT` |
| Dos ponen la misma clave | `FLOW_NODE_KEY_DUPLICATE` en los dos nodos, con "Editar clave" |

### 4.2 API

```ts
import type * as Y from 'yjs';
import type { Binding, FlowDefinition, FlowEdge, FlowMeta, FlowNode, FlowSettings, JsonValue, NodeId, ProcessId } from '@nodeinfinite/contracts';

export function flowDocumentName(processId: ProcessId): string;   // `process:${processId}:flow`
export type FlowRoots = {
  readonly meta: Y.Map<unknown>;
  readonly nodes: Y.Map<unknown>;
  readonly edges: Y.Map<unknown>;
  readonly bindings: Y.Map<unknown>;
  readonly settings: Y.Map<unknown>;
};
export function getFlowRoots(doc: Y.Doc): FlowRoots;
/** Campos planos del Y.Map de un nodo (todo menos `parameters`, que es un Y.Map). */
export const NODE_FIELDS = ['id', 'key', 'type', 'typeVersion', 'label', 'position', 'policy', 'credentials', 'parentId', 'disabled'] as const;
export type NodeField = (typeof NODE_FIELDS)[number];

// ---- Lectura: nunca lanza; lo inválido se ignora y se cuenta ----
export function readMeta(meta: Y.Map<unknown>): FlowMeta | null;
/** `value` tiene que ser un Y.Map con id === key. Un parámetro que no es JSON se descarta solo y se cuenta. */
export function readNode(key: string, value: unknown): { readonly node: FlowNode; readonly ignoredParameters: number } | null;
export function readEdge(key: string, value: unknown): FlowEdge | null;          // id === key
export function readBinding(key: string, value: unknown): Binding | null;        // elementId === key
export function readSettings(settings: Y.Map<unknown>): FlowSettings;            // lo inválido se omite campo por campo
export type FlowDocumentRead = {
  readonly meta: FlowMeta | null;
  /** Nodos y conexiones ordenados por id (UUIDv7 = orden de creación); vínculos ordenados por elementId. */
  readonly definition: FlowDefinition;
  /** Entradas y parámetros descartados por no cumplir la forma. */
  readonly ignoredEntries: number;
  /** meta.schemaVersion > FLOW_SCHEMA_VERSION: se abre en solo lectura. */
  readonly isNewerSchema: boolean;
};
export function readFlowDocument(doc: Y.Doc): FlowDocumentRead;

// ---- Escritura: se llaman dentro de doc.transact(…, origin) ----
export function writeNode(roots: FlowRoots, node: FlowNode): void;               // crea el Y.Map con su Y.Map de parámetros
export function getNodeMap(roots: FlowRoots, nodeId: NodeId): Y.Map<unknown> | undefined;
/** `undefined` borra el campo. */
export function setNodeField<F extends Exclude<NodeField, 'id'>>(nodeMap: Y.Map<unknown>, field: F, value: FlowNode[F] | undefined): void;
/** `undefined` borra el parámetro. */
export function setNodeParameter(nodeMap: Y.Map<unknown>, name: string, value: JsonValue | undefined): void;
export function writeEdge(roots: FlowRoots, edge: FlowEdge): void;
export function writeBinding(roots: FlowRoots, binding: Binding): void;          // clave: binding.elementId
/** Escribe meta si falta. Devuelve true si escribió. */
export function ensureMeta(roots: FlowRoots, processId: ProcessId): boolean;
```

Reglas del codec:
- **Nunca escribe al leer.** La normalización (descartar lo inválido) ocurre en la lectura y da lo mismo en todos los clientes.
- Las conexiones hacia nodos que no existen **se conservan** en la `definition`: `validateFlow` las informa para que se puedan quitar.
- Los valores JSON se guardan como contenido plano de Yjs (copias), nunca como objetos mutables compartidos.

---

## 5. Lenguaje de expresiones (`@nodeinfinite/expressions`)

Implementa ADR-0012. Sin dependencias: ni Zod, ni DOM, ni otros paquetes internos. La versión normativa para usuarios y para el backend se publica en `docs/13-lenguaje-de-expresiones.md` (U2), con la misma gramática.

### 5.1 Gramática (EBNF)

```
template        = { text | escape | interpolation } ;
escape          = "\{{" ;                               (* escribe "{{" literal; el texto no tiene otros escapes *)
interpolation   = "{{" expression "}}" ;                (* espacios libres adentro; un "}}" dentro de un texto entre comillas no cierra *)
expression      = conditional ;
conditional     = nullish [ "?" expression ":" expression ] ;      (* asocia a la derecha *)
nullish         = logicalOr { "??" logicalOr } ;
logicalOr       = logicalAnd { "or" logicalAnd } ;
logicalAnd      = equality { "and" equality } ;
equality        = comparison [ ( "==" | "!=" ) comparison ] ;      (* sin encadenar: a == b == c es chainedComparison *)
comparison      = additive [ ( "<" | "<=" | ">" | ">=" ) additive ] ;
additive        = multiplicative { ( "+" | "-" ) multiplicative } ;
multiplicative  = unary { ( "*" | "/" | "%" ) unary } ;
unary           = ( "not" | "-" ) unary | postfix ;
postfix         = primary { "." name | "[" expression "]" } ;
primary         = number | string | "true" | "false" | "null" | list | call | identifier | "(" expression ")" ;
call            = identifier "(" [ expression { "," expression } ] ")" ;   (* solo nombres sueltos: a.b() es callNotAllowed *)
list            = "[" [ expression { "," expression } ] "]" ;             (* coma final: trailingComma *)
identifier      = ( letra ASCII | "_" ) { letra ASCII | dígito | "_" } ;   (* reservadas: and or not true false null *)
name            = identifier | palabra reservada ;                         (* después de "." vale cualquier nombre: output.null *)
number          = dígito { dígito } [ "." dígito { dígito } ] ;            (* si le sigue una letra o "_": invalidNumber *)
string          = "'" { carácter | escape-texto } "'" | '"' { carácter | escape-texto } '"' ;
escape-texto    = "\" ( "'" | '"' | "\" | "n" | "r" | "t" ) ;              (* otro escape: invalidEscape *)
```

**Operadores de otros lenguajes.** El lexer reconoce `&&`, `||`, `!` (suelto), `===`, `!==`, `=` (suelto) y `?.`. Produce el issue `EXPR_UNSUPPORTED_OPERATOR` con `params: { operator, suggestion }` (`and`, `or`, `not`, `==`, `!=`, `==`, `.`) y sigue el parseo **como si** se hubiera escrito la sugerencia, para que el resto del análisis funcione.

### 5.2 Semántica

El dominio de valores es JSON. "Faltante" es `null`: no existe `undefined`.

| Construcción | Resultado |
|---|---|
| Raíces | Un identificador suelto tiene que ser una raíz del contexto. En un flujo: `EXPRESSION_ROOTS = ['nodes', 'vars', 'loop', 'execution', 'process']`. En un resumen de negocio: solo `parameters`. |
| `nodes.<clave>` | Tiene que seguir con `.output` o `.status` (si no, `EXPR_NODE_MEMBER_UNKNOWN`). `nodes["clave"]` equivale a `nodes.clave`; un índice no literal sobre `nodes` es `EXPR_DYNAMIC_NODE_REFERENCE`. |
| `execution`, `process`, `loop` | Miembros fijos: `execution.id`, `.startedAt`, `.test`; `process.id`, `.name`; `loop.item`, `.index`. Otro miembro: `EXPR_UNKNOWN_CONTEXT_MEMBER`. `vars.<nombre>` es libre. |
| `a.b` | Propiedad **propia** de un objeto plano, leída con `Object.getOwnPropertyDescriptor(a, b)?.value` (un *getter* da `null`). `__proto__`, `constructor` y `prototype` siempre dan `null`. Sobre un no-objeto: `null`. |
| `a[i]` | Lista e índice entero no negativo: el elemento o `null`. Objeto y texto: la propiedad propia o `null`. Cualquier otra combinación: `null`. |
| Plantilla | Si es **una sola** interpolación (con espacios alrededor, a lo sumo), conserva el tipo del resultado. Si se mezcla con texto, el resultado es texto (`toTemplateText`): string tal cual; número `String(n)`; booleano `true`/`false`; `null` `''`; lista u objeto `JSON.stringify`. `options.as = 'text'` fuerza texto también en una sola interpolación. `""` da `""`. |
| Verdad | Falsos: `false`, `null`, `0`, `''` y `[]`. Todo lo demás es verdadero. `and`, `or` (en cortocircuito) y `not` devuelven booleanos. El ternario usa la misma verdad. |
| `==`, `!=` | Igualdad JSON en profundidad, sin conversiones; en objetos no importa el orden de las claves. |
| `<`, `<=`, `>`, `>=` | Número con número o texto con texto (por unidades UTF-16; las fechas ISO se comparan como texto). Otra combinación: `EXPR_TYPE_MISMATCH`. |
| `+` | Dos números suman. Si uno de los lados es texto, concatena con `toTemplateText`. Otra combinación: `EXPR_TYPE_MISMATCH`. |
| `- * / %` y `-x` | Solo números. Dividir por 0: `EXPR_DIVISION_BY_ZERO`. Resultado no finito: `EXPR_NOT_FINITE`. |
| `a ?? b` | `a`, salvo que sea `null`: entonces `b`. |

Siempre termina: no hay bucles, definiciones, asignaciones ni recursión del usuario. Nunca se usa `eval`, `Function` ni `vm`; ESLint lo hace cumplir en todo el monorepo.

### 5.3 Funciones (lista cerrada, `EXPRESSION_LIBRARY_VERSION = 1`)

| Función | Argumentos | Resultado |
|---|---|---|
| `upper`, `lower`, `trim`, `capitalize` | (texto) | texto |
| `replace` | (texto, buscar, reemplazo) | Todas las apariciones literales (sin expresiones regulares) |
| `split` | (texto, separador) | lista de textos |
| `contains` | (texto o lista, valor) | booleano |
| `startsWith`, `endsWith` | (texto, prefijo o sufijo) | booleano |
| `text` | (valor) | texto, con `toTemplateText` |
| `number` | (texto o número) | número; si no se puede: `EXPR_FUNCTION_ERROR` |
| `round` | (n, decimales = 0, de 0 a 10) | número |
| `floor`, `ceil`, `abs` | (n) | número |
| `min`, `max` | (n, n, …) de 2 a 20, o (lista de números) | número |
| `length` | (texto o lista) | número |
| `first`, `last` | (lista) | elemento o `null` |
| `join` | (lista, separador = `', '`) | texto |
| `isEmpty` | (valor) | `true` para `null`, `''`, `[]` y `{}` |
| `now` | () | `context.now` (ISO). Determinista: lo da quien evalúa |
| `formatDate` | (fecha, patrón, zona = `context.timezone`) | Texto. Tokens `d dd M MM MMMM yy yyyy H HH mm ss EEEE`; el texto literal va entre `'…'` y `''` es una comilla; otra letra fuera de comillas: `EXPR_FUNCTION_ERROR`. Nombres con `Intl.DateTimeFormat(context.locale)` |
| `addDays` | (fecha, n, zona = `context.timezone`) | ISO en UTC. Suma días de calendario en esa zona y conserva la hora local aunque cambie el horario de verano |
| `addHours`, `addMinutes` | (fecha, n) | ISO en UTC (tiempo absoluto) |

Una fecha es ISO 8601 con `Z` u offset, o `YYYY-MM-DD` (medianoche en la zona pedida). Una fecha inválida es `EXPR_INVALID_DATE`; una zona que `Intl` rechaza, `EXPR_FUNCTION_ERROR`.

### 5.4 Límites (`DEFAULT_EXPRESSION_LIMITS`)

| Límite | Valor | Al superarlo |
|---|---|---|
| `maxTemplateLength` | 10 000 caracteres | `EXPR_TOO_LONG` (análisis) |
| `maxDepth` | 32 niveles de anidamiento | `EXPR_TOO_DEEP` (análisis) |
| `maxInterpolations` | 100 | `EXPR_TOO_MANY_INTERPOLATIONS` (análisis) |
| `maxSteps` | 10 000 nodos del AST evaluados | `EXPR_STEP_LIMIT` (evaluación) |
| `maxStringLength` | 100 000 caracteres por texto intermedio | `EXPR_STRING_TOO_LONG` |
| `maxListLength` | 10 000 elementos por lista intermedia | `EXPR_RESULT_TOO_LARGE` |
| `maxResultLength` | 1 000 000 caracteres del resultado serializado | `EXPR_RESULT_TOO_LARGE` |

`MAX_EXPRESSION_TEMPLATE_LENGTH` de `contracts` es igual a `maxTemplateLength` (test de consistencia en `flow-rules`).

### 5.5 API pública

```ts
export type Span = { readonly start: number; readonly end: number };   // offsets UTF-16 en la plantilla completa; end exclusivo
export type ReadonlyJson = null | boolean | number | string | readonly ReadonlyJson[] | { readonly [key: string]: ReadonlyJson };

export const SYNTAX_REASONS = [
  'invalidCharacter', 'unterminatedString', 'invalidEscape', 'invalidNumber', 'unexpectedToken', 'unexpectedEnd',
  'unclosedInterpolation', 'emptyInterpolation', 'chainedComparison', 'callNotAllowed', 'trailingComma',
] as const;
export type SyntaxReason = (typeof SYNTAX_REASONS)[number];

export const EXPRESSION_ISSUE_CODES = [
  'EXPR_SYNTAX', 'EXPR_TOO_LONG', 'EXPR_TOO_DEEP', 'EXPR_TOO_MANY_INTERPOLATIONS', 'EXPR_UNSUPPORTED_OPERATOR',
  'EXPR_UNKNOWN_FUNCTION', 'EXPR_ARGUMENT_COUNT', 'EXPR_ARGUMENT_TYPE', 'EXPR_INVALID_TIMEZONE',
  'EXPR_UNKNOWN_ROOT', 'EXPR_ROOT_NOT_AVAILABLE', 'EXPR_UNKNOWN_CONTEXT_MEMBER', 'EXPR_DYNAMIC_NODE_REFERENCE',
  'EXPR_NODE_MEMBER_UNKNOWN',
] as const;
export type ExpressionIssueCode = (typeof EXPRESSION_ISSUE_CODES)[number];
/** EXPR_SYNTAX lleva params.reason (SyntaxReason). Solo EXPR_INVALID_TIMEZONE es advertencia. */
export type ExpressionIssue = {
  readonly code: ExpressionIssueCode;
  readonly severity: 'error' | 'warning';
  readonly span: Span;
  readonly params: Readonly<Record<string, string | number>>;
};

export type ExpressionLimits = {
  maxTemplateLength: number; maxDepth: number; maxInterpolations: number;
  maxSteps: number; maxStringLength: number; maxListLength: number; maxResultLength: number;
};
export const DEFAULT_EXPRESSION_LIMITS: Readonly<ExpressionLimits>;

export const EXPRESSION_ROOTS: readonly ['nodes', 'vars', 'loop', 'execution', 'process'];
export const CONTEXT_MEMBERS: { readonly execution: readonly ['id', 'startedAt', 'test']; readonly process: readonly ['id', 'name']; readonly loop: readonly ['item', 'index'] };

// ---- AST ----
export type BinaryOperator = '+' | '-' | '*' | '/' | '%' | '==' | '!=' | '<' | '<=' | '>' | '>=' | 'and' | 'or' | '??';
export type ExprNode =
  | { readonly kind: 'literal'; readonly value: string | number | boolean | null; readonly span: Span }
  | { readonly kind: 'list'; readonly items: readonly ExprNode[]; readonly span: Span }
  | { readonly kind: 'identifier'; readonly name: string; readonly span: Span }
  | { readonly kind: 'member'; readonly object: ExprNode; readonly property: string; readonly propertySpan: Span; readonly span: Span }
  | { readonly kind: 'index'; readonly object: ExprNode; readonly index: ExprNode; readonly span: Span }
  | { readonly kind: 'call'; readonly callee: string; readonly calleeSpan: Span; readonly args: readonly ExprNode[]; readonly span: Span }
  | { readonly kind: 'unary'; readonly operator: 'not' | '-'; readonly operand: ExprNode; readonly span: Span }
  | { readonly kind: 'binary'; readonly operator: BinaryOperator; readonly left: ExprNode; readonly right: ExprNode; readonly span: Span }
  | { readonly kind: 'conditional'; readonly test: ExprNode; readonly consequent: ExprNode; readonly alternate: ExprNode; readonly span: Span };
export type TemplatePart =
  | { readonly kind: 'text'; readonly value: string; readonly span: Span }
  /** expression es null si esa interpolación no parsea: una rota no impide analizar las demás. */
  | { readonly kind: 'interpolation'; readonly expression: ExprNode | null; readonly span: Span; readonly innerSpan: Span };
export type ParsedTemplate = {
  readonly source: string;
  readonly parts: readonly TemplatePart[];
  readonly isSingleExpression: boolean;
  /** Sintaxis, límites y operadores no soportados. */
  readonly issues: readonly ExpressionIssue[];
};
/** Nunca lanza. */
export function parseTemplate(source: string, limits?: Partial<ExpressionLimits>): ParsedTemplate;
export function hasInterpolation(source: string): boolean;

// ---- Referencias ----
export type PathSegment = { readonly kind: 'field'; readonly name: string } | { readonly kind: 'index'; readonly index: number } | { readonly kind: 'dynamic' };
/** Referencia estática a un nodo: nodes.<key>, nodes["<key>"] o nodes['<key>']. */
export type NodeReference = {
  readonly key: string;
  readonly keySpan: Span;
  readonly keyNotation: 'dot' | 'bracket';
  readonly property: 'output' | 'status' | null;
  /** Lo que sigue a .output. */
  readonly path: readonly PathSegment[];
  readonly span: Span;
};
export function collectNodeReferences(parsed: ParsedTemplate): readonly NodeReference[];

// ---- Análisis estático (no conoce el grafo) ----
export type AnalysisOptions = {
  /** Raíces de este tipo de plantilla: EXPRESSION_ROOTS en un flujo, ['parameters'] en un resumen. */
  readonly knownRoots: readonly string[];
  /** Raíces disponibles en este lugar ('loop' solo dentro de un contenedor). */
  readonly allowedRoots: readonly string[];
  readonly limits?: Partial<ExpressionLimits>;
};
export type TemplateAnalysis = {
  readonly parsed: ParsedTemplate;
  /** parsed.issues + funciones, aridad, tipos de literales, zonas literales, raíces y referencias. */
  readonly issues: readonly ExpressionIssue[];
  readonly nodeReferences: readonly NodeReference[];
};
export function analyzeTemplate(template: string | ParsedTemplate, options: AnalysisOptions): TemplateAnalysis;

// ---- Evaluación ----
export type EvaluationContext = {
  readonly roots: Readonly<Record<string, ReadonlyJson>>;
  readonly now: string;        // ISO
  readonly timezone: string;   // IANA
  readonly locale: string;     // 'es-AR'
};
export const EVALUATION_ERROR_CODES = [
  'EXPR_HAS_ISSUES', 'EXPR_UNKNOWN_ROOT', 'EXPR_UNKNOWN_FUNCTION', 'EXPR_TYPE_MISMATCH', 'EXPR_DIVISION_BY_ZERO',
  'EXPR_NOT_FINITE', 'EXPR_FUNCTION_ERROR', 'EXPR_INVALID_DATE', 'EXPR_STEP_LIMIT', 'EXPR_STRING_TOO_LONG',
  'EXPR_RESULT_TOO_LARGE',
] as const;
export type EvaluationError = { readonly code: (typeof EVALUATION_ERROR_CODES)[number]; readonly span: Span; readonly params: Readonly<Record<string, string | number>> };
/** Una plantilla con errores de sintaxis da EXPR_HAS_ISSUES. Nunca lanza. */
export function evaluateTemplate(
  parsed: ParsedTemplate,
  context: EvaluationContext,
  options?: { readonly as?: 'value' | 'text'; readonly limits?: Partial<ExpressionLimits> },
): { readonly ok: true; readonly value: ReadonlyJson } | { readonly ok: false; readonly error: EvaluationError };
export function toTemplateText(value: ReadonlyJson): string;

// ---- Edición ----
/** Renombra solo el tramo de la clave en las interpolaciones que parsean; el resto del texto queda igual.
 *  No toca `recibir_turno_2` al renombrar `recibir_turno`, ni textos entre comillas, ni texto fuera de {{ }}. */
export function renameNodeKey(source: string, fromKey: string, toKey: string):
  { readonly source: string; readonly replacements: number; readonly skippedInterpolations: number };

/** Para los chips. Una interpolación que es exactamente una referencia completa → reference; otra válida → expression; rota → invalid. */
export type DescribedPart =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'reference'; readonly reference: NodeReference; readonly source: string; readonly span: Span }
  | { readonly kind: 'expression'; readonly source: string; readonly references: readonly NodeReference[]; readonly span: Span }
  | { readonly kind: 'invalid'; readonly source: string; readonly span: Span };
export function describeTemplate(parsed: ParsedTemplate): readonly DescribedPart[];

/** "nodes.recibir_turno.output.cliente.email"; usa ["…"] si un segmento no es un identificador. */
export function formatNodeReference(key: string, property: 'output' | 'status', path: readonly (string | number)[]): string;
export function wrapInterpolation(expression: string): string;   // "{{ expr }}"

export type CompletionProvider = {
  readonly roots: readonly string[];
  readonly functions: readonly ExpressionFunctionName[];
  nodeKeys(): readonly { readonly key: string; readonly label: string; readonly detail?: string }[];
  fields(key: string, path: readonly (string | number)[]): readonly { readonly name: string; readonly label?: string; readonly detail?: string }[];
};
export type CompletionItem = { readonly kind: 'root' | 'node' | 'nodeProperty' | 'field' | 'function'; readonly label: string; readonly insertText: string; readonly detail?: string };
/** null si el cursor no está dentro de una interpolación. Contextos: al empezar un identificador; después de "nodes.";
 *  después de "nodes.<key>." (output o status); después de "nodes.<key>.output." y más campos. */
export function getCompletions(source: string, cursor: number, provider: CompletionProvider):
  { readonly replaceFrom: number; readonly replaceTo: number; readonly items: readonly CompletionItem[] } | null;

// ---- Funciones ----
export const EXPRESSION_LIBRARY_VERSION = 1;
export const EXPRESSION_FUNCTION_NAMES = [
  'upper', 'lower', 'trim', 'capitalize', 'replace', 'split', 'contains', 'startsWith', 'endsWith', 'text',
  'number', 'round', 'floor', 'ceil', 'abs', 'min', 'max', 'length', 'first', 'last', 'join', 'isEmpty',
  'now', 'formatDate', 'addDays', 'addHours', 'addMinutes',
] as const;
export type ExpressionFunctionName = (typeof EXPRESSION_FUNCTION_NAMES)[number];
export type ArgumentKind = 'any' | 'text' | 'number' | 'list' | 'textOrList' | 'date' | 'timezone' | 'datePattern';
export type FunctionSignature = {
  readonly minArgs: number; readonly maxArgs: number;
  /** Tipo de cada argumento; el último se repite si la función es variádica. */
  readonly params: readonly ArgumentKind[];
  readonly returns: 'any' | 'text' | 'number' | 'boolean' | 'list' | 'date';
};
export const FUNCTION_SIGNATURES: Readonly<Record<ExpressionFunctionName, FunctionSignature>>;
```

### 5.6 Reglas de `analyzeTemplate`

| Situación | Issue |
|---|---|
| Sintaxis, límites, operador de otro lenguaje | Los de `parseTemplate` |
| Función que no existe | `EXPR_UNKNOWN_FUNCTION` `{ name }` |
| Cantidad de argumentos fuera de rango | `EXPR_ARGUMENT_COUNT` `{ name, min, max, got }` |
| Literal de tipo incompatible con el parámetro, o patrón literal de `formatDate` inválido | `EXPR_ARGUMENT_TYPE` `{ name, index, expected }` (index desde 1) |
| Zona literal que `Intl` rechaza | `EXPR_INVALID_TIMEZONE` `{ timezone }` (advertencia) |
| Identificador suelto que no está en `knownRoots` | `EXPR_UNKNOWN_ROOT` `{ name }` |
| Raíz conocida pero no en `allowedRoots` | `EXPR_ROOT_NOT_AVAILABLE` `{ name }` |
| Miembro inexistente de `execution`, `process` o `loop` | `EXPR_UNKNOWN_CONTEXT_MEMBER` `{ root, member }` |
| `nodes` solo o con índice no literal | `EXPR_DYNAMIC_NODE_REFERENCE` |
| `nodes.<key>` sin `.output` ni `.status` | `EXPR_NODE_MEMBER_UNKNOWN` `{ member }` (`''` si no hay) |

Lo que depende del grafo (claves que no existen, ancestros, campos de la salida) lo resuelve `flow-rules` con `collectNodeReferences` (§6.7).

---

## 6. Reglas del flujo (`@nodeinfinite/flow-rules`)

Reglas puras sobre `FlowDefinition` y el catálogo. Alcance fijo (ADR-0015): grafo, puertos, parámetros, claves, instanciación, conexiones, alcance de expresiones, validación, estado de los pasos, resumen de negocio y sugerencia de conexiones. **No** incluye búsqueda en el catálogo (front), sugeridor por palabras clave (front) ni resolución de expresiones en ejecución (futuro `engine`).

### 6.1 Grafo (`graph.ts`)

```ts
export type FlowGraph = {
  readonly nodeIds: readonly NodeId[];
  readonly outgoing: ReadonlyMap<NodeId, readonly FlowEdge[]>;
  readonly incoming: ReadonlyMap<NodeId, readonly FlowEdge[]>;
};
/** Ignora las conexiones a nodos que no existen y los lazos (un nodo consigo mismo). */
export function buildFlowGraph(definition: Pick<FlowDefinition, 'nodes' | 'edges'>): FlowGraph;
/** Componentes fuertemente conexos con más de un nodo (Tarjan). Cada uno ordenado por id; la lista, por su primer id. */
export function findCycles(graph: FlowGraph): readonly (readonly NodeId[])[];
/** Kahn con prioridad por id menor (determinista). null si hay ciclos. */
export function topologicalOrder(graph: FlowGraph): readonly NodeId[] | null;
export function wouldCreateCycle(graph: FlowGraph, source: NodeId, target: NodeId): boolean;

export type FlowAncestry = {
  /** Del más cercano al más lejano: por distancia en el grafo, después por posición (y, x) y después por id. */
  ancestorsOf(nodeId: NodeId): readonly NodeId[];
  isAncestor(candidate: NodeId, of: NodeId): boolean;
  distance(candidate: NodeId, of: NodeId): number | null;
  /** True si `candidate` está en todos los caminos desde un disparador hasta `of` (dominador con una raíz virtual).
   *  Con ciclos en el grafo devuelve true siempre: no se emiten advertencias falsas. */
  alwaysRunsBefore(candidate: NodeId, of: NodeId): boolean;
};
/** Calcula lo necesario la primera vez que se pide y lo memoriza. */
export function computeAncestry(definition: FlowDefinition, graph: FlowGraph, triggerIds: readonly NodeId[]): FlowAncestry;
```

### 6.2 Puertos (`ports.ts`)

```ts
export type ResolvedPort = { readonly name: string; readonly label?: string; readonly origin: 'static' | 'dynamic' | 'error' };
export type ResolvedPorts = { readonly inputs: readonly ResolvedPort[]; readonly outputs: readonly ResolvedPort[] };
/**
 * Dinámicos: prefix + item[nameField] por cada ítem objeto con nameField de texto no vacío; los repetidos se ignoran
 * (gana el primero); tope maxPorts. Label: item[labelField] si es texto fijo no vacío; si no, fallbackLabel con {n}.
 * Orden: before, ítems, after. "error" al final si supportsErrorPort y effectivePolicy(...).onError === 'continue'.
 */
export function resolvePorts(nodeType: CatalogNodeType, node: Pick<FlowNode, 'parameters' | 'policy'>): ResolvedPorts;
/** node.policy ?? nodeType.defaultPolicy ?? { onError: 'fail' }. */
export function effectivePolicy(nodeType: CatalogNodeType, node: Pick<FlowNode, 'policy'>): NodePolicy;
/** Forma de la salida. fromParameter: objeto con una propiedad (AnyParameterSchema) por cada item[nameField] de texto. */
export function resolveOutputShape(nodeType: CatalogNodeType, node: Pick<FlowNode, 'parameters'>): ParameterSchema | undefined;
/** Salidas que existían antes y ya no: lo que hay que podar al cambiar un parámetro o la política. */
export function removedOutputPorts(before: ResolvedPorts, after: ResolvedPorts): readonly string[];
```

### 6.3 Parámetros (`parameters.ts`)

```ts
export type ParameterIssue = {
  readonly code: Extract<FlowDiagnosticCode, `FLOW_PARAMETER_${string}`>;
  readonly path: ParameterPath;
  readonly params: Readonly<Record<string, string | number>>;
  readonly fix?: 'convertToExpression';
};
export type ExpressionSite = { readonly path: ParameterPath; readonly template: string; readonly schema: ParameterSchema };
/** Recorre el valor contra el dialecto. Nunca lanza. Reglas en la tabla de abajo. */
export function validateParameters(schema: ObjectParameterSchema, parameters: Readonly<Record<string, JsonValue>>):
  { readonly issues: readonly ParameterIssue[]; readonly expressions: readonly ExpressionSite[] };
/** Toma los `default`. Una lista con `default` lo usa (regenerando los campos autoId); si no tiene y minItems ≥ 1,
 *  arma esa cantidad de ítems con los defaults de sus campos y genera los autoId con generateId. */
export function defaultParameters(schema: ObjectParameterSchema, generateId: () => string): Record<string, JsonValue>;
/** Todos los { $expr } con su camino. */
export function listExpressionSites(parameters: Readonly<Record<string, JsonValue>>): readonly { readonly path: ParameterPath; readonly template: string }[];
/** x-ui.showWhen contra los hermanos. Si el hermano del que depende es una expresión, el campo cuenta como visible. */
export function isFieldVisible(schema: ParameterSchema, siblings: Readonly<Record<string, JsonValue>>): boolean;
export function schemaAtPath(schema: ObjectParameterSchema, path: ParameterPath): ParameterSchema | undefined;
/** Para los mensajes: title, o la clave humanizada ("fecha_turno" → "Fecha turno"); en un índice, "<itemTitle> <n>". */
export function parameterLabelAt(schema: ObjectParameterSchema, path: ParameterPath): string;
/** Campo requerido: está en `required` y es visible, o tiene requiredWhenShown y es visible. */
export function isFieldRequired(parent: ObjectParameterSchema, name: string, siblings: Readonly<Record<string, JsonValue>>): boolean;
```

| Caso | Resultado |
|---|---|
| Campo oculto por `showWhen` | No se valida |
| Requerido y ausente, `''` o `{ $expr: '' }` | `FLOW_PARAMETER_REQUIRED` (nunca `TOO_SHORT`). Con `default`, no hace falta |
| `{ $expr }` en un campo con `x-expression` | Se registra como `ExpressionSite`; no se valida el tipo (lo hace el motor al ejecutar, doc 06) |
| `{ $expr }` en un campo sin `x-expression` | `FLOW_PARAMETER_EXPRESSION_NOT_ALLOWED` |
| Texto fijo con `{{` | `FLOW_PARAMETER_LOOKS_LIKE_EXPRESSION` (advertencia), con arreglo `convertToExpression` si el campo acepta expresiones |
| Plantilla mixta (texto y datos) en un campo `number`, `integer` o `boolean` | `FLOW_PARAMETER_EXPRESSION_ALWAYS_TEXT` (advertencia) `{ expected }` |
| Tipo equivocado | `FLOW_PARAMETER_TYPE` `{ expected: 'text' \| 'number' \| 'integer' \| 'boolean' \| 'list' \| 'object' }` |
| `enum` | `FLOW_PARAMETER_ENUM` |
| `minLength` / `maxLength` | `FLOW_PARAMETER_TOO_SHORT` `{ min }` / `TOO_LONG` `{ max }` |
| `minimum` / `maximum` (y exclusivos) | `FLOW_PARAMETER_TOO_SMALL` `{ min }` / `TOO_LARGE` `{ max }` |
| `integer` con decimales | `FLOW_PARAMETER_NOT_INTEGER` |
| `format` presente | Se valida el formato y se ignora `pattern`: email `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`; uri con `URL.canParse` y protocolo http o https; date-time ISO con zona; date `YYYY-MM-DD`; time `HH:mm[:ss]`. Falla: `FLOW_PARAMETER_FORMAT` `{ format }` |
| Solo `pattern` | `new RegExp(pattern, 'u')` (el catálogo es nuestro y confiable; ADR-0016). Falla: `FLOW_PARAMETER_PATTERN` |
| `minItems` / `maxItems` | `FLOW_PARAMETER_TOO_FEW_ITEMS` `{ min }` / `TOO_MANY_ITEMS` `{ max }` |
| Campo `autoId` de un ítem con texto vacío o repetido | `FLOW_PARAMETER_ITEM_ID` |
| `uniqueBy`: valor repetido (exacto, sin espacios en los bordes) | `FLOW_PARAMETER_DUPLICATE_ITEM` `{ value }` en el ítem posterior |
| Clave que no está en `properties` | `FLOW_PARAMETER_UNKNOWN` `{ name }` (advertencia) |

### 6.4 Claves (`keys.ts`)

```ts
export function isValidNodeKey(key: string): boolean;   // NODE_KEY_PATTERN y largo ≤ MAX_NODE_KEY_LENGTH
/**
 * "Reviso la agenda" → "reviso_la_agenda". NFD sin diacríticos, minúsculas, todo lo que no es [a-z0-9] → "_",
 * colapsar, recortar "_" de los bordes, cortar en 40 en un límite de palabra, "paso_" adelante si empieza con dígito.
 * Vacío: se arma desde el tipo (core.sendEmail → send_email). Tomada: _2, _3…
 * "¿Hay lugar?" → hay_lugar · "Ñandú" → nandu · "1° aviso" → paso_1_aviso
 */
export function deriveNodeKey(label: string, existingKeys: ReadonlySet<string>, fallbackType: string): string;
/** La clave más parecida a distancia de Levenshtein ≤ 2, o null. Desempate: la más corta y después alfabética. */
export function nearestKey(key: string, candidates: Iterable<string>): string | null;

export type KeyRenameError = { readonly code: 'KEY_INVALID' } | { readonly code: 'KEY_TAKEN'; readonly nodeId: NodeId } | { readonly code: 'NODE_NOT_FOUND' };
export type KeyRenamePlan = {
  readonly nodeId: NodeId; readonly oldKey: string; readonly newKey: string;
  /** Un valor nuevo por cada parámetro de primer nivel con referencias a la clave vieja. */
  readonly parameterUpdates: readonly { readonly nodeId: NodeId; readonly name: string; readonly value: JsonValue }[];
  readonly replacedReferences: number;
  /** Cantidad de nodos distintos que cambian (para la vista previa "3 referencias en 2 nodos"). */
  readonly affectedNodes: number;
  /** Interpolaciones con errores de sintaxis: no se pudieron revisar y no se tocan. */
  readonly skippedInterpolations: number;
};
/** Pura: no escribe. La vista previa del inspector la llama sin aplicar. */
export function planNodeKeyRename(definition: FlowDefinition, nodeId: NodeId, newKey: string): Result<KeyRenamePlan, KeyRenameError>;
```

### 6.5 Instanciar y conectar (`instantiate.ts`, `connection.ts`)

```ts
/** label = options.label (recortado a 120) ?? display.name; key = deriveNodeKey; parameters = defaultParameters;
 *  typeVersion = nodeType.version; sin policy (se usa la del catálogo por defecto). */
export function instantiateNode(nodeType: CatalogNodeType, options: {
  readonly position: FlowPosition;
  readonly label?: string;
  readonly existingKeys: ReadonlySet<string>;
  readonly generateId: () => string;
}): Omit<FlowNode, 'id'>;

export type ConnectRejection =
  | 'SAME_NODE' | 'NODE_NOT_FOUND' | 'UNKNOWN_SOURCE_PORT' | 'UNKNOWN_TARGET_PORT'
  | 'TARGET_IS_TRIGGER' | 'DUPLICATE' | 'WOULD_CREATE_CYCLE';
/** Lo que el editor consulta antes de conectar (al arrastrar y en "Conectar con…"). */
export function checkConnection(definition: FlowDefinition, catalog: CatalogLookup, source: PortRef, target: PortRef): Result<void, ConnectRejection>;
```

### 6.6 Alcance de expresiones (`scope.ts`)

```ts
export type ScopeNode = {
  readonly nodeId: NodeId; readonly key: string; readonly label: string;
  readonly category: NodeCategory | undefined;
  readonly distance: number;
  readonly alwaysRuns: boolean;
  readonly outputShape: ParameterSchema | undefined;
};
/** Los ancestros de nodeId, del más cercano al más lejano. */
export function buildExpressionScope(definition: FlowDefinition, nodeId: NodeId, catalog: CatalogLookup, ancestry: FlowAncestry): readonly ScopeNode[];
/** Campos de una forma en un camino (para el selector de datos y el autocompletado). Hasta 4 niveles. */
export function shapeFields(shape: ParameterSchema | undefined, path: readonly (string | number)[]):
  readonly { readonly name: string; readonly label: string; readonly kind: 'text' | 'number' | 'boolean' | 'list' | 'object' | 'any' }[];
/** Adaptador al CompletionProvider de expressions. */
export function completionProviderFor(scope: readonly ScopeNode[], options: { readonly inContainer: boolean }): CompletionProvider;
```

### 6.7 Validación (`validate.ts`)

```ts
export type BoardContext = {
  readonly processId: ProcessId;
  readonly elements: ReadonlyMap<string, { readonly kind: BoardElementKind; readonly frameId: string | null }>;
};
export interface CredentialLookup { exists(credentialId: string, type: string): boolean }
export type ValidateFlowOptions = {
  readonly catalog: CatalogLookup & { latest?(type: string): CatalogNodeType | undefined };
  /** draft: credenciales como advertencia; publish: obligatorias contra CredentialLookup. */
  readonly mode: 'draft' | 'publish';
  readonly credentials?: CredentialLookup;
  /** Sin board, no se revisa que los vínculos apunten a elementos del tablero. */
  readonly board?: BoardContext;
  /** Variables conocidas; sin esto, `vars.x` no se revisa. */
  readonly variables?: ReadonlySet<string>;
  /** Entradas descartadas al leer el documento (FlowDocumentRead.ignoredEntries). */
  readonly ignoredEntries?: number;
};
export type FlowValidationResult = {
  /** Orden: flujo; nodos por posición (y, x, id); conexiones por id; vínculos por elementId. Dentro de un objetivo:
   *  por parameterPath (unido con "."), span.start y código. */
  readonly diagnostics: readonly FlowDiagnostic[];
  readonly errorCount: number;
  readonly warningCount: number;
  readonly flowLevel: readonly FlowDiagnostic[];
  readonly byNodeId: ReadonlyMap<NodeId, readonly FlowDiagnostic[]>;
  readonly byEdgeId: ReadonlyMap<EdgeId, readonly FlowDiagnostic[]>;
  readonly byElementId: ReadonlyMap<string, readonly FlowDiagnostic[]>;
  readonly ancestry: FlowAncestry;
};
export const DIAGNOSTIC_SEVERITY: Readonly<Record<FlowDiagnosticCode, DiagnosticSeverity>>;   // tabla §6.9
export function validateFlow(definition: FlowDefinition, options: ValidateFlowOptions): FlowValidationResult;

export interface FlowValidator {
  validate(definition: FlowDefinition, extra?: { readonly board?: BoardContext; readonly ignoredEntries?: number }): FlowValidationResult;
}
/** Cachea por identidad de FlowNode los issues de parámetros y el análisis de sus plantillas, y los parseos por texto
 *  (LRU de 2 000). El grafo y las referencias se recalculan siempre. */
export function createFlowValidator(options: Omit<ValidateFlowOptions, 'board' | 'ignoredEntries'>): FlowValidator;
/** Para PublishFlow: ok con la definición si no hay errores (las advertencias no bloquean). */
export function validateFlowForPublish(definition: FlowDefinition, options: ValidateFlowOptions): Result<FlowDefinition, readonly FlowDiagnostic[]>;
export function emptyFlowDefinition(): FlowDefinition;
```

**Algoritmo de `validateFlow`** (determinista: las entradas se procesan ordenadas por id):

1. **Documento y límites.** `ignoredEntries > 0` → `FLOW_DOCUMENT_ENTRIES_IGNORED`. Más de `MAX_FLOW_NODES` nodos o `MAX_FLOW_EDGES` conexiones → `FLOW_TOO_MANY_NODES` / `_EDGES`.
2. **Cada nodo.** Clave con formato inválido → `FLOW_NODE_KEY_INVALID` (fix `editKey`); repetida → `FLOW_NODE_KEY_DUPLICATE` en **cada** nodo que la usa (fix `editKey`); `label.trim() === ''` → `FLOW_NODE_LABEL_EMPTY`; tipo inexistente → `FLOW_NODE_TYPE_UNKNOWN`; versión inexistente → `FLOW_NODE_TYPE_VERSION_UNKNOWN`; hay una versión más nueva → `FLOW_NODE_TYPE_OUTDATED`; `parentId` que no apunta a un nodo con `container: true` → `FLOW_NODE_PARENT_INVALID`; `JSON.stringify(parameters).length > MAX_NODE_PARAMETERS_JSON_LENGTH` → `FLOW_NODE_PARAMETERS_TOO_LARGE`. Un nodo sin tipo conocido no sigue a los pasos 7 y 8.
3. **Puertos.** `resolvePorts` en cada nodo con tipo conocido.
4. **Conexiones,** en orden de id (todas con fix `removeEdge`): origen o destino inexistente → `FLOW_EDGE_UNKNOWN_NODE` `{ side }`; de un nodo a sí mismo → `FLOW_EDGE_SELF_LOOP`; destino disparador → `FLOW_EDGE_INTO_TRIGGER`; puerto de origen o destino inexistente (si los dos tipos se conocen) → `FLOW_EDGE_UNKNOWN_PORT` `{ side, port }`; mismo par de puertos que una anterior → `FLOW_EDGE_DUPLICATE`.
5. **Ciclos.** Con las conexiones válidas, cada conexión dentro de un componente de `findCycles` → `FLOW_CYCLE` `{ size }` (objetivo: la conexión).
6. **Disparadores y alcance.** Ningún nodo de categoría `trigger` sin `disabled` → `FLOW_NO_TRIGGER` `{ disabledTriggers }` (fix `addTrigger`). Un nodo que no es disparador y que ningún disparador activo alcanza → `FLOW_NODE_UNREACHABLE`.
7. **Parámetros** de cada nodo sin `disabled` (un nodo desactivado no corre): `validateParameters` → `FLOW_PARAMETER_*`.
8. **Expresiones,** por cada `ExpressionSite`:
   - `analyzeTemplate` con `knownRoots = EXPRESSION_ROOTS` y `allowedRoots = EXPRESSION_ROOTS` sin `loop` (no hay contenedores). Mapeo uno a uno: `EXPR_SYNTAX` → `FLOW_EXPRESSION_SYNTAX` `{ reason, position }`; `EXPR_TOO_LONG` / `TOO_DEEP` / `TOO_MANY_INTERPOLATIONS` → `FLOW_EXPRESSION_LIMIT` `{ limit: 'length' | 'depth' | 'interpolations', max }`; el resto, al código `FLOW_EXPRESSION_*` del mismo nombre.
   - Por cada referencia: clave inexistente → `FLOW_EXPRESSION_UNKNOWN_NODE` `{ key }`, y si `nearestKey` encuentra una, `params.suggestion` y fix `replaceReference`; clave repetida → `FLOW_EXPRESSION_AMBIGUOUS_NODE`; el propio nodo → `FLOW_EXPRESSION_SELF_REFERENCE`; no es ancestro → `FLOW_EXPRESSION_NOT_ANCESTOR`; ancestro desactivado → `FLOW_EXPRESSION_REFERENCES_DISABLED`; ancestro que no `alwaysRunsBefore` → `FLOW_EXPRESSION_MAYBE_MISSING`; camino estático después de `.output` sobre una forma de objeto **cerrada** (`properties` sin `additionalProperties` verdadero o schema) que no tiene el campo → `FLOW_EXPRESSION_UNKNOWN_FIELD` `{ key, field }` (y se deja de navegar).
   - `vars.<nombre>` con `variables` y sin ese nombre → `FLOW_EXPRESSION_UNKNOWN_VARIABLE`.
   - Todos con objetivo `{ kind: 'node', nodeId, parameterPath, span }`.
9. **Credenciales.** Cada credencial `required` del tipo: en `draft` → `FLOW_CREDENTIAL_PENDING` `{ name }`; en `publish`, si falta en `node.credentials` o no existe en `CredentialLookup` → `FLOW_CREDENTIAL_MISSING` `{ name }`.
10. **Vínculos.** Elemento repetido → `FLOW_BINDING_ELEMENT_DUPLICATE`; nodo en más de un vínculo → `FLOW_BINDING_NODE_DUPLICATE` (fix `unbindElement` del posterior); `nodeIds` inexistentes → `FLOW_BINDING_NODES_MISSING` `{ count }` (fix `pruneBinding`). Con `board`: elemento ausente → `FLOW_BINDING_ELEMENT_MISSING`; marco → `FLOW_BINDING_ELEMENT_IS_FRAME`; `frameId !== processId` → `FLOW_BINDING_ELEMENT_OUTSIDE_PROCESS` (los tres con fix `unbindElement`).
11. **Resultado.** Severidad de la tabla §6.9; `id = ${code}|${target.kind}|${id del objetivo}|${parameterPath.join('.')}|${span?.start ?? ''}|${n}` (n = índice de aparición del mismo prefijo); orden del tipo `FlowValidationResult`.

### 6.8 Estado de los pasos, resumen y conexiones sugeridas

```ts
// steps.ts
export type StepStatusInput = {
  readonly binding: Binding | undefined;
  readonly automationRequest: AutomationRequest | undefined;
  /** Nodos de la versión activa; null mientras no haya versiones publicadas (hoy, siempre). */
  readonly activeNodeIds: ReadonlySet<NodeId> | null;
  readonly live?: { readonly openTasks: number; readonly recentFailures: number };
};
/** binding → inProgress (sin versión activa o con nodos fuera de ella); con live: withProblems > waitingForPerson > automated.
 *  Sin binding: automationRequest → automationRequested; si no, documentation. El vínculo gana sobre el pedido. */
export function deriveStepStatus(input: StepStatusInput): StepStatus;
/** Categoría del primer nodo vinculado que existe (para el ícono del paso). */
export function stepCategory(binding: Binding, nodesById: ReadonlyMap<NodeId, FlowNode>, catalog: CatalogLookup): NodeCategory | undefined;

// summary.ts
/** Evalúa display.businessSummary con la raíz `parameters`: enums con su enumLabel, expresiones con describe(),
 *  listas y objetos y faltantes como "…". Máximo 240 caracteres. */
export function renderBusinessSummary(nodeType: CatalogNodeType, node: Pick<FlowNode, 'parameters'>, describe: (template: string) => string): string;

// edge-suggestions.ts
export type SuggestedEdge = { readonly source: PortRef; readonly target: PortRef; readonly fromElementId: string; readonly toElementId: string };
/** Por cada conector del tablero entre el elemento y otro ya vinculado: del último nodo del vínculo de origen (por
 *  orden topológico) por su primera salida, a la primera entrada del primer nodo del vínculo de destino. Solo las
 *  que pasan checkConnection y no existen ya. Se sugieren; nunca se crean solas (doc 05). */
export function suggestEdgesFromConnectors(input: {
  readonly elementId: string;
  readonly connectors: readonly { readonly from: string; readonly to: string }[];
  readonly definition: FlowDefinition;
  readonly catalog: CatalogLookup;
}): readonly SuggestedEdge[];
```

### 6.9 Diagnósticos: severidad, objetivo y mensaje

Los mensajes van en `apps/web/src/i18n/es/flow-vocabulary.ts` como `diagnosticMessages: Record<FlowDiagnosticCode, string>` (U1), y `describeDiagnostic` (§9.7) los completa. `{field}` y `{node}` no vienen en `params`: los agrega quien muestra el mensaje (el título del campo sale de `parameterLabelAt`).

| Código | Sev. | Objetivo | `params` | Mensaje |
|---|---|---|---|---|
| `FLOW_NO_TRIGGER` | error | flujo | disabledTriggers | Falta un disparador activo: es el nodo que hace empezar el proceso. |
| `FLOW_TOO_MANY_NODES` | error | flujo | count, max | El flujo tiene {count} nodos y el máximo es {max}. |
| `FLOW_TOO_MANY_EDGES` | error | flujo | count, max | El flujo tiene {count} conexiones y el máximo es {max}. |
| `FLOW_DOCUMENT_ENTRIES_IGNORED` | aviso | flujo | count | Se ignoraron {count} datos dañados del flujo. |
| `FLOW_NODE_KEY_INVALID` | error | nodo | key | La clave «{key}» no es válida: usá minúsculas, números y guiones bajos, empezando por una letra. |
| `FLOW_NODE_KEY_DUPLICATE` | error | nodo | key | Otro nodo ya usa la clave «{key}». |
| `FLOW_NODE_LABEL_EMPTY` | aviso | nodo | — | Este nodo no tiene nombre. |
| `FLOW_NODE_TYPE_UNKNOWN` | error | nodo | type | El tipo «{type}» no está en el catálogo. |
| `FLOW_NODE_TYPE_VERSION_UNKNOWN` | error | nodo | type, version | La versión {version} de «{type}» no está en el catálogo. |
| `FLOW_NODE_TYPE_OUTDATED` | aviso | nodo | type, version, latest | Hay una versión más nueva de este tipo de nodo (la {latest}). |
| `FLOW_NODE_PARENT_INVALID` | error | nodo | — | Este nodo está dentro de un contenedor que no existe. |
| `FLOW_NODE_UNREACHABLE` | aviso | nodo | — | Ningún disparador llega a este nodo: nunca va a correr. |
| `FLOW_NODE_PARAMETERS_TOO_LARGE` | error | nodo | size, max | Los parámetros ocupan demasiado: {size} caracteres (el máximo es {max}). |
| `FLOW_EDGE_UNKNOWN_NODE` | error | conexión | side | Esta conexión apunta a un nodo que ya no existe. |
| `FLOW_EDGE_UNKNOWN_PORT` | error | conexión | side, port | La conexión usa «{port}», que ya no existe en ese nodo. |
| `FLOW_EDGE_SELF_LOOP` | error | conexión | — | Un nodo no puede conectarse consigo mismo. |
| `FLOW_EDGE_INTO_TRIGGER` | error | conexión | — | Un disparador no recibe conexiones: es el que empieza el proceso. |
| `FLOW_EDGE_DUPLICATE` | aviso | conexión | — | Esta conexión está repetida. |
| `FLOW_CYCLE` | error | conexión | size | Esta conexión cierra un ciclo entre {size} nodos. Los flujos no vuelven atrás. |
| `FLOW_PARAMETER_REQUIRED` | error | campo | — | «{field}» es obligatorio. |
| `FLOW_PARAMETER_TYPE` | error | campo | expected | «{field}» tiene que ser {expected}. |
| `FLOW_PARAMETER_ENUM` | error | campo | — | Elegí una de las opciones de «{field}». |
| `FLOW_PARAMETER_TOO_SHORT` | error | campo | min | «{field}» tiene que tener al menos {min} caracteres. |
| `FLOW_PARAMETER_TOO_LONG` | error | campo | max | «{field}» puede tener hasta {max} caracteres. |
| `FLOW_PARAMETER_TOO_SMALL` | error | campo | min | «{field}» tiene que ser {min} o más. |
| `FLOW_PARAMETER_TOO_LARGE` | error | campo | max | «{field}» tiene que ser {max} o menos. |
| `FLOW_PARAMETER_NOT_INTEGER` | error | campo | — | «{field}» tiene que ser un número entero. |
| `FLOW_PARAMETER_FORMAT` | error | campo | format | Por formato: «{field}» tiene que ser un email válido / una dirección web válida (https://…) / una fecha y hora válidas / una fecha válida / una hora válida (HH:mm). |
| `FLOW_PARAMETER_PATTERN` | error | campo | — | «{field}» no tiene el formato esperado. |
| `FLOW_PARAMETER_TOO_FEW_ITEMS` | error | campo | min | «{field}» necesita al menos {min}. |
| `FLOW_PARAMETER_TOO_MANY_ITEMS` | error | campo | max | «{field}» puede tener hasta {max}. |
| `FLOW_PARAMETER_ITEM_ID` | error | campo | — | Un elemento de «{field}» no tiene un identificador válido o está repetido. |
| `FLOW_PARAMETER_DUPLICATE_ITEM` | error | campo | value | «{value}» está repetido en «{field}». |
| `FLOW_PARAMETER_UNKNOWN` | aviso | campo | name | Este tipo de nodo no usa «{name}»: se va a ignorar. |
| `FLOW_PARAMETER_EXPRESSION_NOT_ALLOWED` | error | campo | — | «{field}» no acepta expresiones. |
| `FLOW_PARAMETER_LOOKS_LIKE_EXPRESSION` | aviso | campo | — | «{field}» está en modo Fijo, así que las llaves se usan como texto. ¿Querías una expresión? |
| `FLOW_PARAMETER_EXPRESSION_ALWAYS_TEXT` | aviso | campo | expected | La expresión de «{field}» mezcla texto y datos, así que da texto; el campo espera {expected}. |
| `FLOW_CREDENTIAL_PENDING` | aviso | nodo | name | Para publicar, este nodo va a necesitar la credencial «{name}». Las credenciales llegan con el servidor. |
| `FLOW_CREDENTIAL_MISSING` | error | nodo | name | Falta elegir la credencial «{name}». |
| `FLOW_EXPRESSION_SYNTAX` | error | campo + tramo | reason, position | La expresión de «{field}» tiene un error: {reason}. |
| `FLOW_EXPRESSION_LIMIT` | error | campo | limit, max | La expresión de «{field}» es demasiado grande: {limit}. |
| `FLOW_EXPRESSION_UNSUPPORTED_OPERATOR` | error | campo + tramo | operator, suggestion | «{operator}» no existe en las expresiones: usá «{suggestion}». |
| `FLOW_EXPRESSION_UNKNOWN_FUNCTION` | error | campo + tramo | name | La función «{name}» no existe. |
| `FLOW_EXPRESSION_ARGUMENT_COUNT` | error | campo + tramo | name, min, max, got | «{name}» recibe de {min} a {max} datos, y tiene {got}. |
| `FLOW_EXPRESSION_ARGUMENT_TYPE` | error | campo + tramo | name, index, expected | El dato {index} de «{name}» tiene que ser {expected}. |
| `FLOW_EXPRESSION_INVALID_TIMEZONE` | aviso | campo + tramo | timezone | «{timezone}» no es una zona horaria conocida. |
| `FLOW_EXPRESSION_UNKNOWN_ROOT` | error | campo + tramo | name | No se reconoce «{name}». Las expresiones empiezan por nodes, execution, process o vars. |
| `FLOW_EXPRESSION_ROOT_NOT_AVAILABLE` | error | campo + tramo | name | «{name}» no está disponible acá. |
| `FLOW_EXPRESSION_UNKNOWN_CONTEXT_MEMBER` | error | campo + tramo | root, member | «{root}» no tiene «{member}». |
| `FLOW_EXPRESSION_DYNAMIC_REFERENCE` | error | campo + tramo | — | Indicá el nodo con su clave, por ejemplo nodes.recibir_turno.output. |
| `FLOW_EXPRESSION_NODE_MEMBER_UNKNOWN` | error | campo + tramo | member | Después de la clave del nodo va .output o .status. |
| `FLOW_EXPRESSION_UNKNOWN_NODE` | error | campo + tramo | key, suggestion? | No hay ningún nodo con la clave «{key}». (+ "¿Quisiste decir «{suggestion}»?" si hay sugerencia) |
| `FLOW_EXPRESSION_AMBIGUOUS_NODE` | error | campo + tramo | key | Hay más de un nodo con la clave «{key}». |
| `FLOW_EXPRESSION_SELF_REFERENCE` | error | campo + tramo | — | Un nodo no puede usar su propia salida. |
| `FLOW_EXPRESSION_NOT_ANCESTOR` | error | campo + tramo | key | «{field}» usa datos de «{key}», que corre después o en otra rama. Solo se pueden usar datos de nodos anteriores. |
| `FLOW_EXPRESSION_MAYBE_MISSING` | aviso | campo + tramo | key | «{key}» puede no haber corrido cuando llegue este nodo: está en una rama que quizás no se toma. Usá ?? para un valor por defecto. |
| `FLOW_EXPRESSION_REFERENCES_DISABLED` | aviso | campo + tramo | key | «{key}» está desactivado: su dato va a faltar. |
| `FLOW_EXPRESSION_UNKNOWN_FIELD` | aviso | campo + tramo | key, field | La salida de «{key}» no tiene el campo «{field}». |
| `FLOW_EXPRESSION_UNKNOWN_VARIABLE` | aviso | campo + tramo | name | La variable «{name}» no está definida. |
| `FLOW_BINDING_ELEMENT_DUPLICATE` | error | vínculo | — | El paso del tablero tiene más de un vínculo. |
| `FLOW_BINDING_NODE_DUPLICATE` | error | vínculo | — | Un nodo está vinculado a más de un paso del tablero. |
| `FLOW_BINDING_NODES_MISSING` | aviso | vínculo | count | El vínculo incluye {count} nodos que ya no existen. |
| `FLOW_BINDING_ELEMENT_MISSING` | aviso | vínculo | — | El paso del tablero vinculado ya no existe. |
| `FLOW_BINDING_ELEMENT_OUTSIDE_PROCESS` | aviso | vínculo | — | El paso del tablero vinculado quedó fuera de este proceso. |
| `FLOW_BINDING_ELEMENT_IS_FRAME` | aviso | vínculo | — | El vínculo apunta a un proceso entero, no a un paso. |

`FLOW_EXPRESSION_UNKNOWN_FIELD` usa `{field}` del camino (lo pone validateFlow en `params`), no el título del parámetro. Ningún mensaje tiene llaves que no sean parámetros. Los textos de `{reason}`, `{expected}`, `{limit}` y `{format}` salen de los `Record` de `flow-vocabulary.ts` (§9.7).

---

## 7. Contrato de nodos (`@nodeinfinite/node-sdk`)

### 7.1 Parámetros y metadatos (`src/parameters.ts`)

```ts
import { z } from 'zod';
import type { ParameterUi, ShowWhen } from '@nodeinfinite/contracts';

export { z };
export type ParameterJsonMeta = { title?: string; description?: string; 'x-expression'?: true; 'x-ui'?: ParameterUi };
/** Registro propio: lo lee toJSONSchema({ metadata }). Nada va al globalRegistry de Zod. */
export const parameterMetadata: z.core.$ZodRegistry<ParameterJsonMeta>;

export type FieldMeta = {
  title: string;                                   // obligatorio: todo campo tiene título visible
  description?: string; widget?: ParameterUi['widget']; placeholder?: string;
  enumLabels?: Readonly<Record<string, string>>; showWhen?: ShowWhen; requiredWhenShown?: boolean;
  autoId?: boolean; uniqueBy?: string; itemTitle?: string; addLabel?: string; advanced?: boolean;
};
/** Marca un campo que acepta expresiones. Se aplica al schema base: `field(expr(z.email()), {...}).optional()`. */
export function expr<S extends z.ZodType>(schema: S): S;
/** Título, ayuda y pistas de formulario. Combina con lo que ya tenga el schema en el registro. */
export function field<S extends z.ZodType>(schema: S, meta: FieldMeta): S;
```

### 7.2 Definición (`src/define-node.ts`)

```ts
import type { z } from 'zod';
import type { CredentialRequirement, JsonValue, NodeCategory, NodeDisplay, NodePolicy, Result, SideEffects } from '@nodeinfinite/contracts';

export type PortDefinition = { readonly name: string; readonly label?: string };
export type DynamicPortsDefinition = {
  readonly fromParameter: string; readonly nameField: string; readonly labelField: string;
  readonly fallbackLabel: string; readonly prefix: string;
  readonly before?: readonly PortDefinition[]; readonly after?: readonly PortDefinition[]; readonly maxPorts?: number;   // 20
};
export type PortsDefinition = readonly PortDefinition[] | DynamicPortsDefinition;
export type DynamicOutputDefinition = { readonly fromParameter: string; readonly nameField: string };
export type NodeParametersSchema = z.ZodObject;

interface NodeTypeBase<P extends NodeParametersSchema> {
  readonly type: `${string}.${string}`;
  readonly version: number;
  readonly display: NodeDisplay;
  readonly credentials?: readonly CredentialRequirement[];
  readonly parameters: P;
  /** Nunca se declara "error": aparece solo con onError 'continue' (D5). */
  readonly outputs: PortsDefinition;
  readonly output?: z.ZodType | DynamicOutputDefinition;
  readonly sideEffects: SideEffects;
  readonly defaultPolicy?: NodePolicy;
}

/** execute y resume son métodos, no propiedades: así un NodeDefinition<P> se guarda como AnyNodeType sin `any`. */
export interface NodeDefinition<P extends NodeParametersSchema = NodeParametersSchema> extends NodeTypeBase<P> {
  readonly kind: 'node';
  readonly category: Exclude<NodeCategory, 'trigger'>;
  readonly inputs: PortsDefinition;
  readonly container?: boolean;
  /** Cuándo está listo con varias entradas (ADR-0011). Por defecto 'allSettled'. Solo lo usa el motor. */
  readiness?(parameters: z.output<P>): 'allSettled' | 'firstDelivered';
  execute(ctx: NodeExecutionContext<z.output<P>>): Promise<NodeResult>;
  /** Cómo sigue después de una espera. Sin resume: success(resolución) por "main". */
  resume?(ctx: NodeExecutionContext<z.output<P>>, resolution: WaitResolution): Promise<NodeResult>;
}

export interface TriggerDefinition<P extends NodeParametersSchema = NodeParametersSchema> extends NodeTypeBase<P> {
  readonly kind: 'trigger';
  readonly category: 'trigger';
  activate?(ctx: TriggerActivationContext<z.output<P>>): Promise<Result<TriggerRegistration, NodeFailure>>;
  deactivate?(ctx: TriggerActivationContext<z.output<P>>, registration: TriggerRegistration): Promise<void>;
  receive(ctx: TriggerReceiveContext<z.output<P>>, event: TriggerEvent): Promise<NodeResult>;
}

export type AnyNodeType = NodeDefinition | TriggerDefinition;

/** Agrega kind, aplica la obligatoriedad condicional (x-ui.showWhen + requiredWhenShown) con un superRefine en la raíz
 *  (no cambia el JSON Schema) y congela el objeto. */
export function defineNode<P extends NodeParametersSchema>(definition: Omit<NodeDefinition<P>, 'kind'>): NodeDefinition<P>;
export function defineTrigger<P extends NodeParametersSchema>(definition: Omit<TriggerDefinition<P>, 'kind' | 'category'>): TriggerDefinition<P>;
```

### 7.3 Contexto (`src/context.ts`)

```ts
export type NodeFailure = { readonly code: string; readonly message: string; readonly businessMessage?: string; readonly retryable: boolean };
export type NodeResult =
  | { readonly kind: 'success'; readonly output: JsonValue; readonly ports?: readonly string[] }
  | { readonly kind: 'wait'; readonly condition: WaitCondition }
  | { readonly kind: 'failure'; readonly failure: NodeFailure };
export type WaitCondition =
  | { readonly until: string }                                            // ISO 8601
  | { readonly event: { readonly name: string; readonly timeoutAt?: string } }
  | { readonly task: { readonly taskId: string; readonly dueAt?: string } };
export type WaitResolution =
  | { readonly kind: 'timeReached'; readonly at: string }
  | { readonly kind: 'event'; readonly payload: JsonValue }
  | { readonly kind: 'taskCompleted'; readonly result: JsonValue; readonly completedBy: string }
  | { readonly kind: 'taskExpired' };
export type IncomingData = { readonly fromNodeKey: string; readonly port: string; readonly output: JsonValue };
export type DecryptedCredential = { readonly type: string; readonly data: Readonly<Record<string, string>> };
export interface NodeLogger {
  info(message: string, fields?: Readonly<Record<string, JsonValue>>): void;
  warn(message: string, fields?: Readonly<Record<string, JsonValue>>): void;
  error(message: string, fields?: Readonly<Record<string, JsonValue>>): void;
}

export interface NodeExecutionContext<P> {
  readonly parameters: P;                         // ya resueltos y validados contra el schema
  readonly input: JsonValue | undefined;          // atajo: una sola conexión de entrada
  readonly inputs: readonly IncomingData[];       // todas las ramas que entregaron (Unir)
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
  ): Promise<Result<{ status: number; headers: Readonly<Record<string, string>>; bodyText: string }, { kind: 'network' | 'timeout' | 'blocked'; detail: string }>>;
}
export interface EmailSender {
  send(credential: DecryptedCredential, message: { to: string; subject: string; body: string },
    options: { idempotencyKey: string; signal: AbortSignal }): Promise<Result<{ messageId: string }, { detail: string; temporary: boolean }>>;
}
export interface HumanTaskService {
  create(task: { kind: 'task' | 'approval'; title: string; description?: string; assignTo: string; dueAt?: string },
    options: { idempotencyKey: string }): Promise<Result<{ taskId: string }, NodeFailure>>;
}
export type NodeServices = { readonly http: HttpClient; readonly email: EmailSender; readonly tasks: HumanTaskService };

export type TriggerRegistration = { readonly kind: string; readonly data: JsonValue };
export interface WebhookAllocator { allocate(options: { method: HttpMethod }): Promise<{ endpointId: string; url: string }>; release(endpointId: string): Promise<void> }
export interface ScheduleRegistrar { register(rule: { cron: string; timezone: string }): Promise<{ scheduleId: string }>; unregister(scheduleId: string): Promise<void> }
export interface TriggerActivationContext<P> {
  readonly parameters: P; readonly webhooks: WebhookAllocator; readonly schedules: ScheduleRegistrar;
  readonly process: { readonly id: string; readonly timezone: string }; readonly logger: NodeLogger;
}
export interface TriggerReceiveContext<P> {
  readonly parameters: P; readonly logger: NodeLogger;
  success(output: JsonValue): NodeResult; fail(failure: NodeFailure): NodeResult;
}
export type TriggerEvent =
  | { readonly kind: 'manual'; readonly payload: JsonValue }
  | { readonly kind: 'webhook'; readonly method: HttpMethod; readonly body: JsonValue; readonly query: Readonly<Record<string, string>>; readonly safeHeaders: Readonly<Record<string, string>> }
  | { readonly kind: 'schedule'; readonly scheduledAt: string };
```

### 7.4 Catálogo, registro y contrato (`src/catalog.ts`, `src/registry.ts`, `src/contract.ts`)

```ts
export type CatalogBuildIssue =
  | { code: 'DUPLICATE_TYPE_VERSION'; type: string; version: number }
  | { code: 'INVALID_TYPE_NAME'; type: string }
  | { code: 'PARAMETERS_NOT_REPRESENTABLE'; type: string; detail: string }       // toJSONSchema lanzó
  | { code: 'PARAMETERS_OUTSIDE_DIALECT'; type: string; paths: string[] }        // no parsea con objectParameterSchemaSchema
  | { code: 'OUTPUT_OUTSIDE_DIALECT'; type: string; paths: string[] }
  | { code: 'RESERVED_ERROR_PORT'; type: string }
  | { code: 'DYNAMIC_PORTS_PARAMETER_INVALID'; type: string; parameter: string };
/**
 * z.toJSONSchema(parameters, { metadata: parameterMetadata, io: 'input', unrepresentable: 'throw',
 *   reused: 'inline', cycles: 'throw', target: 'draft-2020-12' }); se quita `$schema` y se parsea con contracts.
 * El output se convierte igual con io: 'output'. container = def.container ?? false; supportsErrorPort = def.kind === 'node'.
 */
export function toCatalogNodeType(definition: AnyNodeType): Result<CatalogNodeType, CatalogBuildIssue[]>;
/** Orden: categoría (orden de NODE_CATEGORIES), type y version. hash = stableHash(nodeTypes). */
export function buildCatalog(definitions: readonly AnyNodeType[]): Result<NodeCatalog, CatalogBuildIssue[]>;
/** JSON con claves ordenadas y dos FNV-1a de 32 bits concatenados (16 caracteres hexadecimales). */
export function stableHash(value: JsonValue): string;

export class NodeRegistry {
  static create(definitions: readonly AnyNodeType[]): Result<NodeRegistry, CatalogBuildIssue[]>;
  get(type: string, version: number): AnyNodeType | undefined;
  latest(type: string): AnyNodeType | undefined;
  list(): readonly AnyNodeType[];
  catalog(): NodeCatalog;          // se calcula una vez; es lo que va a servir GET /catalog/node-types
}

export type ContractIssue = { readonly type: string; readonly code: string; readonly detail: string };
/**
 * Verifica: el tipo cumple NODE_TYPE_PATTERN; version ≥ 1; display completo; al menos 3 keywords, en minúscula y sin
 * repetidos; puertos estáticos únicos, que cumplen PORT_NAME_PATTERN y no se llaman "error"; los puertos dinámicos
 * apuntan a una lista de objetos con nameField (autoId) y labelField; todo campo tiene title; parameters y output
 * dentro del dialecto.
 */
export function checkNodeContract(definition: AnyNodeType): ContractIssue[];
```

`./testing` (`src/testing.ts`), todos registran las llamadas que reciben:

```ts
export function createTestContext<P>(options: {
  parameters: P; input?: JsonValue; inputs?: IncomingData[]; services?: Partial<NodeServices>;
  credentials?: Record<string, DecryptedCredential>; now?: Date; test?: boolean; timezone?: string;
}): NodeExecutionContext<P> & { readonly logs: readonly { level: 'info' | 'warn' | 'error'; message: string }[] };
export function createTestTriggerContext<P>(options: { parameters: P }): TriggerReceiveContext<P> & TriggerActivationContext<P>;
export function fakeHttpClient(responses: readonly HttpFakeResponse[]): HttpClient & { readonly requests: readonly unknown[] };
export function fakeEmailSender(options?: { fail?: { temporary: boolean } }): EmailSender & { readonly sent: readonly unknown[] };
export function fakeTaskService(): HumanTaskService & { readonly created: readonly unknown[] };
/** Test de contrato de doc 06: los puertos que activa un resultado existen en las salidas declaradas para esos parámetros. */
export function undeclaredPorts(definition: AnyNodeType, parameters: Readonly<Record<string, JsonValue>>, result: NodeResult): readonly string[];
```

Un servicio que el test no pasó lanza un error claro ("El test no configuró services.email").

---

## 8. Nodos básicos (`@nodeinfinite/nodes-core`)

Los textos visibles de cada nodo (nombre, descripción, keywords, títulos de campos, etiquetas de enums y de puertos) son datos del catálogo y se escriben en español en cada definición, como en doc 06. Cuando haya más idiomas, `buildCatalog` va a recibir el idioma.

| Nodo | `type` v1 | Cat. | Ícono | Entradas → salidas | `sideEffects` | `businessSummary` |
|---|---|---|---|---|---|---|
| Disparador manual | `core.manualTrigger` | trigger | `hand` | — → `main` | none | Empieza cuando alguien lo inicia a mano |
| Webhook | `core.webhook` | trigger | `webhook` | — → `main` | none | Empieza cuando otro sistema avisa algo |
| Horario | `core.schedule` | trigger | `calendar-clock` | — → `main` | none | Empieza solo, a las {{ parameters.time }} |
| Condición | `core.condition` | logic | `git-branch` | `main` → `true` «Sí», `false` «No» | none | Decide si se cumple la condición |
| Switch | `core.switch` | logic | `split` | `main` → `case:<id>` por caso + `fallback` «Ninguno coincide» | none | Elige un camino según {{ parameters.value }} |
| Unir | `core.merge` | logic | `merge` | `main` (varias conexiones) → `main` | none | Junta las ramas del proceso |
| Esperar | `core.wait` | logic | `hourglass` | `main` → `main` | none | Espera antes de seguir |
| Tarea humana | `core.humanTask` | human | `user-check` | `main` → `completed` «Completada», `expired` «Vencida» | non-idempotent | Le pide a {{ parameters.assignTo }}: {{ parameters.title }} |
| Aprobación | `core.approval` | human | `badge-check` | `main` → `approved` «Aprobada», `rejected` «Rechazada», `expired` «Vencida» | non-idempotent | Pide la aprobación de {{ parameters.approver }} |
| Pedido HTTP | `core.httpRequest` | action | `globe` | `main` → `main` | non-idempotent | Se comunica con otro sistema |
| Enviar email | `core.sendEmail` | action | `mail` | `main` → `main` | non-idempotent | Envía un email a {{ parameters.to }} |
| Definir campos | `core.setFields` | data | `braces` | `main` → `main` | none | Prepara los datos del paso |

Las entradas de los nodos que no son disparadores son `[{ name: 'main', label: 'Entrada' }]`; las de los disparadores, `[]`. Los que no son disparadores suman la salida `error` con `onError: 'continue'` (D5).

### 8.1 Parámetros y salida

| Nodo | Parámetros (Zod con `expr` y `field`) | Salida |
|---|---|---|
| `manualTrigger` | Ninguno. | Cualquier valor (lo que se mande al iniciarlo) |
| `webhook` | `method`: enum `POST · GET · PUT`, por defecto `POST`, «Método». | `{ body: cualquiera, query: objeto de textos, headers: objeto de textos }` |
| `schedule` | `frequency`: enum `daily · weekdays · weekly · monthly`, por defecto `daily` («Todos los días», «De lunes a viernes», «Una vez por semana», «Una vez por mes»). `time`: texto `^([01]\d\|2[0-3]):[0-5]\d$`, por defecto `"09:00"`, «Hora». `weekday`: enum `monday…sunday` («Lunes»…), opcional, `showWhen frequency in [weekly]`, `requiredWhenShown`. `dayOfMonth`: entero 1–28, opcional, `showWhen frequency in [monthly]`, `requiredWhenShown`. | `{ scheduledAt: date-time }` |
| `condition` | `combine`: enum `all · any`, por defecto `all` («Se cumplen todas», «Se cumple alguna»). `rules`: lista de 1 a 20, `itemTitle` «Regla», `addLabel` «Agregar regla». Cada ítem: `left: expr(z.unknown())` «Valor»; `operator`: enum `equals · notEquals · greaterThan · greaterOrEqual · lessThan · lessOrEqual · contains · notContains · isEmpty · isNotEmpty · isTrue · isFalse`, por defecto `equals`, con etiquetas en español; `right: expr(z.unknown()).optional()` «Comparar con», `showWhen operator notIn [isEmpty, isNotEmpty, isTrue, isFalse]`, `requiredWhenShown`. | `{ result: boolean }`. Activa `true` o `false` |
| `switch` | `value: expr(z.unknown())` «Valor a comparar». `cases`: lista de 1 a 20, `itemTitle` «Caso», `addLabel` «Agregar caso». Cada ítem: `id` texto con `widget: hidden` y `autoId`; `label` texto de 0 a 60, por defecto `''`, «Nombre de la salida»; `equals: expr(z.unknown())` «Es igual a». Puertos: `fromParameter` con `parameter: 'cases'`, `nameField: 'id'`, `labelField: 'label'`, `fallbackLabel: 'Caso {n}'`, `prefix: 'case:'`, `after: [{ name: 'fallback', label: 'Ninguno coincide' }]`. | `{ value: cualquiera, matchedCase: texto o null }`. Activa `case:<id>` o `fallback` |
| `merge` | `mode`: enum `waitAll · first`, por defecto `waitAll` («Esperar a todas las ramas», «Seguir con la primera que llegue»). `readiness`: `waitAll` → `allSettled`; `first` → `firstDelivered`. | `{ branches: objeto (clave del nodo de origen → su salida) }` |
| `wait` | `mode`: enum `duration · until`, por defecto `duration` («Un tiempo», «Hasta una fecha»). `amount: expr(z.int().min(1))`, por defecto 1, opcional, `showWhen mode in [duration]`, `requiredWhenShown`. `unit`: enum `minutes · hours · days`, por defecto `hours`, `showWhen mode in [duration]`. `until: expr(z.iso.datetime())`, opcional, `showWhen mode in [until]`, `requiredWhenShown`. | `{ resumedAt: date-time }`. `execute` → `wait({ until })` calculado con `ctx.clock` (si la fecha ya pasó, `success`); `resume` → `success` |
| `humanTask` | `title: expr(z.string().min(1).max(200))` «Qué hay que hacer». `description: expr(z.string().max(2000))`, textarea, opcional. `assignTo: expr(z.string().min(1).max(120))` «Quién lo hace», ayuda «Una persona o un rol del equipo». `dueInHours`: entero 1–720, opcional, «Vence en (horas)». | `{ result: cualquiera, completedBy: texto }`. `resume`: `taskCompleted` → `completed`; `taskExpired` → `expired` |
| `approval` | `title`, `description`, `approver` (como `assignTo`, «Quién aprueba») y `dueInHours`. | `{ approved: boolean, comment: texto, decidedBy: texto }`. `resume`: aprobada → `approved`; rechazada → `rejected`; vencida → `expired` |
| `httpRequest` | `method`: enum `GET · POST · PUT · PATCH · DELETE`, por defecto `GET`. `url: expr(z.url())` «Dirección (URL)». `headers`: lista de hasta 30 `{ name: texto 1–100, value: expr(z.string().max(4000)) }`, por defecto `[]`, `advanced`, `itemTitle` «Encabezado». `query`: igual que `headers`, `itemTitle` «Parámetro». `body: expr(z.string().max(50_000))`, `widget: code`, opcional, `showWhen method in [POST, PUT, PATCH]`. `responseFormat`: enum `json · text`, por defecto `json`, `advanced`. | `{ status: entero, headers: objeto, body: cualquiera }`. Estado ≥ 400: `fail HTTP_ERROR_STATUS` (reintentable con 429 y 5xx; `businessMessage` «El otro sistema respondió con un error ({status}).»). Red: `fail HTTP_NETWORK` (reintentable) |
| `sendEmail` | `to: expr(z.email())` «Para». `subject: expr(z.string().min(1).max(300))` «Asunto». `body: expr(z.string().min(1).max(50_000))` «Mensaje», textarea. Credencial `[{ name: 'smtp', type: 'smtp', required: true }]`. | `{ messageId: texto }`. Rechazo: `fail EMAIL_REJECTED` con `businessMessage` «No se pudo enviar el email a {to}.» y `retryable` según `temporary` |
| `setFields` | `fields`: lista de 1 a 50 `{ name: texto ^[a-zA-Z_][a-zA-Z0-9_]*$ «Nombre», value: expr(z.unknown()) «Valor» }`, `uniqueBy: 'name'`, `itemTitle` «Campo», `addLabel` «Agregar campo». `includeInput`: boolean, por defecto `false`, «Incluir los datos que llegan». | `{ kind: 'fromParameter', parameter: 'fields', nameField: 'name' }` |

**Política por defecto.** Enviar email y Pedido HTTP: `{ retry: { maxAttempts: 3, backoff: 'exponential', initialDelayMs: 2000 }, timeoutMs: 30000, onError: 'fail' }`. Los demás no declaran `defaultPolicy` (quedan en `{ onError: 'fail' }`).

### 8.2 Keywords mínimas

Todas en minúscula y sin repetidos; se pueden agregar más.

| Nodo | Keywords |
|---|---|
| `manualTrigger` | manual, a mano, botón, probar, iniciar, empezar, lanzar |
| `webhook` | webhook, recibir, llega, entra, evento, sistema, api, notificación, aviso, pedido |
| `schedule` | horario, todos los días, cada, semana, mes, hora, programar, diario, mañana |
| `condition` | si, condición, decidir, decisión, hay, verificar, revisar, controlar, comprobar |
| `switch` | según, casos, opciones, tipo, elegir, clasificar, derivar |
| `merge` | unir, juntar, combinar, cuando terminen, ambos |
| `wait` | esperar, espera, después, más tarde, al otro día, antes, pausa, demora, día anterior |
| `humanTask` | tarea, persona, alguien, hacer, completar, encargado, empleado, reviso, preparo, armo, llamo |
| `approval` | aprobar, aprobación, autorizar, visto bueno, firma, jefe |
| `httpRequest` | http, api, sistema, consultar, llamar, integrar, servicio, web, registrar, planilla |
| `sendEmail` | email, mail, correo, mandar, enviar, avisar, notificar, mensaje, confirmar, recordatorio |
| `setFields` | datos, campos, armar, preparar, guardar, variable, calcular, definir |

### 8.3 Catálogo generado

- `src/index.ts` exporta `coreNodeTypes: readonly AnyNodeType[]` y cada nodo.
- `src/catalog.test.ts` hace `await expect(JSON.stringify(catalog, null, 2) + '\n').toMatchFileSnapshot('../catalog/node-types.json')` sobre `buildCatalog(coreNodeTypes)`. Se regenera con `npm run catalog:update -w @nodeinfinite/nodes-core`. En CI, un JSON desactualizado hace fallar el test.
- `src/contract.test.ts` corre `checkNodeContract` en todos los nodos y analiza cada `businessSummary` con `analyzeTemplate(…, { knownRoots: ['parameters'], allowedRoots: ['parameters'] })`: sin issues y solo con parámetros que existen.

---

## 9. Front: modelo y contratos entre unidades

### 9.1 `FlowStore` (`apps/web/src/features/flow-document/flow-store.ts`)

```ts
import type {
  Binding, BindingId, EdgeId, FlowDefinition, FlowEdge, FlowNode, FlowPosition,
  JsonValue, NodeId, NodePolicy, PortRef, ProcessId, Result,
} from '@nodeinfinite/contracts';
import * as Y from 'yjs';
import type { IdGenerator } from '../../shared/ids';
import type { UndoTarget } from '../../shared/undo';

export const FLOW_EDITOR_ORIGIN = 'nodeinfinite:flow-editor';
export const BOARD_ACTION_ORIGIN = 'nodeinfinite:board-action';
export const SYSTEM_ORIGIN = 'nodeinfinite:system';

/** Desde qué vista se hizo un cambio: cada una tiene su historia de deshacer (D7). */
export type EditSurface = 'flowEditor' | 'board';
export type NewNode = Omit<FlowNode, 'id'>;

export type FlowWriteError =
  | { readonly code: 'READ_ONLY' }
  | { readonly code: 'NODE_NOT_FOUND'; readonly nodeId: NodeId }
  | { readonly code: 'KEY_TAKEN'; readonly key: string }
  | { readonly code: 'EDGE_SELF' }
  | { readonly code: 'EDGE_DUPLICATE' }
  | { readonly code: 'ELEMENT_ALREADY_BOUND'; readonly elementId: string }
  | { readonly code: 'NODE_ALREADY_BOUND'; readonly nodeId: NodeId }
  | { readonly code: 'LIMIT_EXCEEDED'; readonly limit: 'nodes' | 'edges' | 'parameters' | 'bindingNodes' }
  | { readonly code: 'INVALID_NODE' };

export type FlowSnapshot = {
  readonly processId: ProcessId;
  readonly readOnly: boolean;
  /** Sube con cada cambio; sirve para memos. */
  readonly revision: number;
  /** Los nodos que no cambiaron conservan su identidad entre snapshots. */
  readonly definition: FlowDefinition;
  readonly nodesById: ReadonlyMap<NodeId, FlowNode>;
  /** Si una clave está repetida, el nodo de id menor. */
  readonly nodeIdByKey: ReadonlyMap<string, NodeId>;
  readonly edgesById: ReadonlyMap<EdgeId, FlowEdge>;
  readonly bindingByElementId: ReadonlyMap<string, Binding>;
  /** Si un nodo está en dos vínculos, el de elementId menor (validateFlow lo informa). */
  readonly bindingByNodeId: ReadonlyMap<NodeId, Binding>;
  readonly ignoredEntries: number;
  readonly history: Readonly<Record<EditSurface, { readonly canUndo: boolean; readonly canRedo: boolean }>>;
};

export class FlowStore {
  readonly processId: ProcessId;
  readonly doc: Y.Doc;
  constructor(options: { processId: ProcessId; doc?: Y.Doc; generateId?: IdGenerator });

  // ---- Lectura (useSyncExternalStore) ----
  readonly subscribe: (listener: () => void) => () => void;
  readonly getSnapshot: () => FlowSnapshot;
  getNode(id: NodeId): FlowNode | undefined;

  /** Después de cargar desde el disco: escribe meta si falta (SYSTEM_ORIGIN) y limpia las historias. */
  initialize(): void;

  // ---- Escritura del editor técnico (FLOW_EDITOR_ORIGIN) ----
  /** Crea el nodo y, si viene connectFrom, la conexión hacia targetPort (por defecto "main"), en una transacción. */
  addNode(node: NewNode, options?: { connectFrom?: PortRef; targetPort?: string }):
    Result<{ nodeId: NodeId; edgeId: EdgeId | null }, FlowWriteError>;
  moveNodes(moves: readonly { id: NodeId; position: FlowPosition }[]): void;
  setNodeLabel(id: NodeId, label: string): Result<void, FlowWriteError>;            // recorta a 120
  /** `undefined` borra el parámetro. pruneOutputPorts borra, en la misma transacción, las conexiones que salen de esos puertos. */
  setParameter(id: NodeId, name: string, value: JsonValue | undefined,
    options?: { pruneOutputPorts?: readonly string[] }): Result<{ prunedEdges: number }, FlowWriteError>;
  setPolicy(id: NodeId, policy: NodePolicy | undefined,
    options?: { pruneOutputPorts?: readonly string[] }): Result<{ prunedEdges: number }, FlowWriteError>;
  setDisabled(id: NodeId, disabled: boolean): Result<void, FlowWriteError>;
  /** Aplica un KeyRenamePlan de flow-rules: clave y parámetros en una sola transacción (un paso de deshacer). */
  applyNodeKeyRename(change: {
    nodeId: NodeId; newKey: string;
    parameterUpdates: readonly { nodeId: NodeId; name: string; value: JsonValue }[];
  }): Result<void, FlowWriteError>;
  removeEdges(ids: readonly EdgeId[]): number;
  /** Con sus conexiones; saca los nodos de su vínculo y borra los vínculos que quedan vacíos. */
  removeNodes(ids: readonly NodeId[]): { removedNodes: number; removedEdges: number; unboundElementIds: readonly string[] };

  // ---- Escritura con superficie explícita (también desde el tablero) ----
  /** Invariantes estructurales: los dos nodos existen, no es un lazo, no está repetida. Los ciclos los revisa quien llama (checkConnection). */
  connect(source: PortRef, target: PortRef, surface?: EditSurface): Result<EdgeId, FlowWriteError>;
  /** Crea el nodo y su vínculo en una sola transacción (ADR-0006). */
  convertElement(input: { elementId: string; node: NewNode }, surface?: EditSurface):
    Result<{ nodeId: NodeId; bindingId: BindingId }, FlowWriteError>;
  bindElement(elementId: string, nodeIds: readonly NodeId[], surface?: EditSurface): Result<BindingId, FlowWriteError>;
  unbindElement(elementId: string, surface?: EditSurface): boolean;
  /** Quita del vínculo los nodos que ya no existen; si queda vacío, lo borra. */
  pruneBinding(elementId: string, surface?: EditSurface): boolean;

  // ---- Historia ----
  undo(surface?: EditSurface): boolean;           // por defecto 'flowEditor'
  redo(surface?: EditSurface): boolean;
  clearHistory(): void;
  /** Adaptador para el UndoCoordinator. id: `flow:<processId>:<surface>`. */
  undoTarget(surface: EditSurface): UndoTarget;
  destroy(): void;
}
```

**Implementación obligatoria:**
- Lee y escribe **solo** con `@nodeinfinite/flow-document` (§4.2).
- Dos `Y.UndoManager` sobre `[nodes, edges, bindings, settings]`: uno con `trackedOrigins: new Set([FLOW_EDITOR_ORIGIN])` y otro con `new Set([BOARD_ACTION_ORIGIN])`, los dos con `captureTimeout: 600`. Cada método estructural llama a `stopCapturing()` antes de escribir; `setParameter` y `setNodeLabel`, solo cuando cambia el par (nodo, parámetro) respecto del último cambio, así escribir en un mismo campo es un solo paso de deshacer.
- **Snapshot incremental:** `observeDeep` sobre `nodes` junta los ids tocados (`event.path[0]` o `event.keysChanged` en el primer nivel); `observe` sobre `edges`, `bindings` y `settings` junta las claves cambiadas; `doc.on('afterTransaction')` vuelve a leer solo lo tocado, arma el snapshot reutilizando los objetos que no cambiaron y avisa una vez por transacción.
- `meta.schemaVersion > FLOW_SCHEMA_VERSION` deja `readOnly: true`: toda escritura devuelve `READ_ONLY` sin tocar nada.
- Los ids nuevos salen de `generateId` (por defecto `newId`) y se parsean con `nodeIdSchema`, `edgeIdSchema` o `bindingIdSchema`: así se obtiene el *brand* sin `as`.
- Límites: `MAX_FLOW_NODES`, `MAX_FLOW_EDGES`, `MAX_BINDING_NODES` y `JSON.stringify(parameters).length ≤ MAX_NODE_PARAMETERS_JSON_LENGTH` → `LIMIT_EXCEEDED`.
- `undoTarget(surface)` emite `'added'` en `stack-item-added` y `stack-item-updated` del `UndoManager` solo si `event.type === 'undo'` y el manager no está rehaciendo (es una acción nueva del usuario), y `'cleared'` en `stack-cleared`.
- `features/flow-document/testing.ts`: `createTestFlowStore(options?)` con ids secuenciales (`n1`, `e1`, `b1`…) y `seedFlow(store, definition)`, que escribe con `SYSTEM_ORIGIN`.

### 9.2 Registro, persistencia, hooks y arreglos (`features/flow-document`)

```ts
export type FlowStorageStatus = 'loading' | 'ready' | 'unavailable';
export type FlowPersistence = { readonly whenSynced: Promise<unknown>; destroy(): void | Promise<void> };
/** null: no hay almacenamiento (modo privado, jsdom); el flujo funciona en memoria. */
export type FlowPersistenceFactory = (documentName: string, doc: Y.Doc) => FlowPersistence | null;
export const indexedDbFlowPersistence: FlowPersistenceFactory;   // new IndexeddbPersistence(`nodeinfinite:${name}`, doc), con try/catch
export const memoryFlowPersistence: FlowPersistenceFactory;      // whenSynced resuelto; para tests

export interface FlowDocumentHandle {
  readonly processId: ProcessId;
  readonly store: FlowStore;
  getStatus(): FlowStorageStatus;
  subscribeStatus(listener: () => void): () => void;
}
export class FlowDocumentRegistry {
  constructor(options: {
    persistence: FlowPersistenceFactory;
    generateId?: IdGenerator;
    releaseDelayMs?: number;   // 30_000
    loadTimeoutMs?: number;    // 4_000, como el tablero
    timers?: { setTimeout(fn: () => void, ms: number): number; clearTimeout(id: number): void };
  });
  /** Sin efectos: crea el handle (store + 'loading') la primera vez. Se puede llamar durante el render. */
  get(processId: ProcessId): FlowDocumentHandle;
  /** Efecto: +1 referencia. De 0 a 1 abre la persistencia. La función devuelta libera; sin referencias,
   *  se destruye después de releaseDelayMs (si nadie volvió a retenerlo). */
  retain(processId: ProcessId): () => void;
  destroyAll(): void;
}
// Al resolverse whenSynced: store.initialize() y 'ready'. Sin persistencia, error o timeout: store.initialize() y 'unavailable'.

export function FlowRegistryProvider(props: { registry: FlowDocumentRegistry; children: ReactNode }): JSX.Element;
export function useFlowRegistry(): FlowDocumentRegistry;
/** registry.get() en useMemo, retain() en un efecto con limpieza y el estado con useSyncExternalStore. */
export function useFlowDocument(processId: ProcessId): { store: FlowStore; status: FlowStorageStatus };
export function useFlowSnapshot(store: FlowStore): FlowSnapshot;

// apply-fix.ts: los arreglos que son escrituras. editKey y addTrigger devuelven false: los resuelve la UI.
export function applyDiagnosticFix(store: FlowStore, fix: DiagnosticFix, surface: EditSurface): boolean;
// replaceReference: lee el parámetro con getJsonAtPath, aplica renameNodeKey de expressions a ese { $expr } y lo escribe.
// convertToExpression: { $expr: <texto fijo> }. removeEdge, unbindElement y pruneBinding: los métodos del store.

// board-links.ts (lectura combinada de tablero y flujo)
export function processElements(board: BoardSnapshot, processId: ProcessId): readonly ContentElement[];
export function elementLabel(element: BoardElement): string;   // primera línea, recortada a 80; marcos: title o «Proceso sin nombre»
/** Elementos de contenido del marco que son pasos: tienen un conector o están vinculados (doc 05). */
export function processSteps(board: BoardSnapshot, processId: ProcessId, bound: ReadonlySet<string>): readonly ContentElement[];
export function bindingLabels(board: BoardSnapshot, flow: FlowSnapshot): ReadonlyMap<NodeId, string>;
```

`features/flow-document/index.ts` exporta todo lo anterior.

### 9.3 Catálogo en el front (`features/node-catalog`)

```ts
// catalog-source.ts
export type CatalogLoadError = { readonly code: 'CATALOG_UNAVAILABLE' } | { readonly code: 'CATALOG_INVALID'; readonly issueCount: number };
export interface NodeCatalogSource { load(signal?: AbortSignal): Promise<Result<NodeCatalog, CatalogLoadError>> }
/** Para tests y para la futura fuente HTTP: parsea con nodeCatalogSchema lo que devuelve `load`. */
export function createNodeCatalogSource(load: () => Promise<unknown>): NodeCatalogSource;

// local-catalog-source.ts: el ÚNICO archivo de apps/web que importa el JSON
export const localNodeCatalogSource: NodeCatalogSource;
// = createNodeCatalogSource(async () => (await import('@nodeinfinite/nodes-core/catalog.json')).default)

// catalog-loader.ts: store externo (sin setState en efectos)
export type NodeCatalogState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly catalog: CatalogIndex }
  | { readonly status: 'error'; readonly error: CatalogLoadError; readonly retry: () => void };
export class NodeCatalogLoader {
  constructor(source: NodeCatalogSource);
  readonly subscribe: (listener: () => void) => () => void;
  readonly getSnapshot: () => NodeCatalogState;
  load(): void;     // idempotente; el resultado se notifica desde el callback de la promesa
  dispose(): void;  // aborta
}
// catalog-context.tsx
export function NodeCatalogProvider(props: { source: NodeCatalogSource; children: ReactNode }): JSX.Element;  // loader en useState; load() en un efecto
export function useNodeCatalog(): NodeCatalogState;

// node-visuals.tsx
export const categoryVisuals: Record<NodeCategory, { readonly icon: LucideIcon; readonly tileClass: string }>;
// trigger → Zap, 'bg-category-trigger text-category-foreground'; action → Play; logic → GitBranch;
// human → UserCheck; data → Braces; subprocess → Workflow
export function nodeTypeIcon(icon: string | undefined, category: NodeCategory): LucideIcon;   // KNOWN_NODE_ICONS → Lucide; si no, el de la categoría
export function CategoryTile(props: { category: NodeCategory; icon?: string; size: 'xs' | 'sm' | 'md' | 'lg' }): JSX.Element;  // 16, 20, 28 y 36 px; aria-hidden

// catalog-search.ts
export type CatalogMatch = { readonly nodeType: CatalogNodeType; readonly score: number; readonly matchedKeywords: readonly string[] };
export function normalizeSearchText(text: string): readonly string[];
export function searchCatalog(catalog: CatalogIndex, query: string, options?: {
  readonly includeCategories?: readonly NodeCategory[]; readonly excludeCategories?: readonly NodeCategory[];
}): readonly CatalogMatch[];
export function suggestNodeTypes(catalog: CatalogIndex, input: {
  readonly text: string; readonly preferCategories?: readonly NodeCategory[]; readonly limit?: number;   // 3
}): readonly CatalogMatch[];

// conversion-suggester.ts: puerto de ADR-0010 (sin TenantContext: lo agrega el backend al envolverlo)
export type ConversionSuggestionInput = {
  readonly element: { readonly text: string; readonly kind: 'sticky' | 'rectangle' | 'diamond' | 'ellipse' | 'text' };
  readonly neighbors: readonly { readonly text: string; readonly direction: 'incoming' | 'outgoing' }[];
  readonly frameName?: string;
  readonly catalog: CatalogIndex;
};
export type ConversionSuggestion = {
  readonly nodes: readonly { readonly type: string; readonly typeVersion: number; readonly label: string; readonly parameters: Readonly<Record<string, JsonValue>> }[];
  readonly edges: readonly { readonly from: number; readonly to: number }[];
  readonly confidence: number;          // de 0 a 1
  readonly explanation: string;         // la IA, en lenguaje de negocio; '' en la implementación por palabras clave
  readonly matchedKeywords: readonly string[];
};
export interface ConversionSuggester { suggest(input: ConversionSuggestionInput, signal?: AbortSignal): Promise<readonly ConversionSuggestion[]> }
/** Un nodo por sugerencia, hasta 3. Al rombo le suma preferCategories ['logic']; sin vecinos de entrada, ['trigger']. */
export const keywordConversionSuggester: ConversionSuggester;
```

**Búsqueda:**
- **Normalización:** NFD sin tildes, minúsculas, sin `¿?¡!.,;:()"'`. Se descartan las palabras vacías `el la los las un una unos unas de del al a y o que se lo le les por para con en mi su me te`.
- **Raíz común:** dos palabras coinciden si comparten un prefijo de al menos `max(4, min(largo) - 2)` letras ("reviso" ~ "revisar", "mando" ~ "mandar"; "casa" no ~ "caso").
- **Puntaje:** frase de una keyword de varias palabras +4 · keyword exacta +3 · keyword por raíz +2 · palabra del nombre +2 · palabra de la descripción +1 · categoría preferida +3 (aunque no haya otra coincidencia). Se descarta lo que suma 0; orden por puntaje y, a igual puntaje, por nombre (`localeCompare('es')`).
- **Consulta vacía:** todo, en orden de catálogo, con puntaje 0.

**Test de límites** (`boundary.test.ts`): recorre `/src/**/*.{ts,tsx}` con `import.meta.glob(..., { query: '?raw', import: 'default', eager: true })` y falla si algún archivo menciona `@nodeinfinite/node-sdk` o `@nodeinfinite/nodes-core` con un subpath distinto de `/catalog.json`, o si `catalog.json` aparece fuera de `local-catalog-source.ts`.

### 9.4 `BoardStore` (cambios)

```ts
// BoardSnapshot no cambia de forma: el pedido viaja en el elemento (contentElement.automationRequest).
export class BoardStore {
  constructor(options?: { doc?: Y.Doc; generateId?: IdGenerator; now?: () => Date });
  /** Solo elementos de contenido dentro de un marco. Nota con trim, hasta 500. false si no corresponde. */
  requestAutomation(elementId: string, note?: string): boolean;
  cancelAutomationRequest(elementId: string): boolean;
  /** id 'board'. Emite 'added' como FlowStore.undoTarget. */
  undoTarget(): UndoTarget;
  // … el resto, igual que hoy
}
```

`setElementText` y `applyGeometry` ya conservan el campo porque copian el elemento; un test lo verifica.

### 9.5 Rutas (`app/navigation.ts`, `app/use-route.ts`)

```ts
export type WorkspaceView = 'board' | 'flow';
export type Route =
  | { readonly view: 'board'; readonly processId: ProcessId | null; readonly elementId: string | null }
  | { readonly view: 'flow'; readonly processId: ProcessId | null; readonly nodeId: NodeId | null };
/** "/" → board(null, null); "/p/:id/board?element=" → board; "/p/:id/flow?node=" → flow; "/flow" → flow(null, null).
 *  Ids fuera de [A-Za-z0-9_-]{1,64} → null. Otra ruta → board(null, null). */
export function parseRoute(location: { readonly pathname: string; readonly search: string }): Route;
export function formatRoute(route: Route): string;
/** useSyncExternalStore sobre 'popstate' y el evento propio 'nodeinfinite:navigate' (que dispara navigate después de
 *  pushState/replaceState); snapshot cacheado por pathname + search. */
export function useRoute(): { readonly route: Route; navigate(route: Route, options?: { readonly replace?: boolean }): void };
```

### 9.6 Compartidos (`shared/`, `app/`, `components/ui/`)

```ts
// shared/undo.ts
export type UndoStackEvent = 'added' | 'cleared';
export interface UndoTarget {
  readonly id: string;
  undo(): boolean; redo(): boolean; canUndo(): boolean; canRedo(): boolean;
  /** 'added' solo para acciones nuevas del usuario: no se emite mientras el propio target deshace o rehace. */
  onStackEvent(listener: (event: UndoStackEvent) => void): () => void;
}
// shared/undo-coordinator.ts
export class UndoCoordinator {
  register(target: UndoTarget): () => void;
  /** Deshace en el target de la última acción nueva; saltea los que ya no pueden deshacer. */
  undo(): boolean;
  redo(): boolean;
  readonly subscribe: (listener: () => void) => () => void;
  readonly getSnapshot: () => { readonly canUndo: boolean; readonly canRedo: boolean };
}
// Lleva una pila de ids de target por acción. 'added' apila (si el tope es otro target) y vacía la pila de rehacer.
// undo: desapila hasta un target que canUndo(), lo deshace y lo apila en rehacer. 'cleared' y register→release quitan sus ids.

// app/use-theme.ts: misma API que hoy, ahora compartida entre todos los que la usan
export type Theme = 'light' | 'dark';
export function useTheme(): { theme: Theme; toggle: () => void };   // useSyncExternalStore sobre un store de módulo;
// un efecto aplica document.documentElement.dataset.theme y lo guarda en 'nodeinfinite.theme' (idempotente)

// shared/use-media-query.ts
export function useMediaQuery(query: string): boolean;              // useSyncExternalStore con matchMedia; false en jsdom

// components/ui/toast.tsx: se agrega (y se exportan los dos tipos que hoy son internos)
export type ToastOptions = { action?: { label: string; onAction: () => void }; tone?: ToastTone };
export type ShowToast = (message: string, options?: ToastOptions) => void;
/** Escribe en la misma región aria-live de los avisos, sin aviso visible. Es la única región de la vista. */
export function useAnnounce(): (message: string) => void;
```

**Primitivas** (`components/ui/`, U5). Solo tokens; sin textos propios: todo texto llega por props o por claves `ui.*`.

| Componente | Props |
|---|---|
| `Dialog` | `{ open, onClose, title, description?, size: 'sm' \| 'md' \| 'lg', initialFocusRef?, children, footer? }`. Portal a `body`, `z-(--z-index-overlay)`, trampa de foco, `Esc`, devuelve el foco a quien lo abrió, entra con `nf-enter`. |
| `Popover` | `{ anchorRef, open, onClose, placement: 'bottom-start' \| 'top-start' \| 'right-start', labelledBy?, children }`. `Esc` y clic afuera cierran. |
| `Tabs` | `{ label, tabs: { id; label; badge?: string; disabled?: boolean }[], selectedId, onSelect, renderPanel }`. *Roving tabindex*, flechas, `Home`, `End`. |
| `SegmentedControl<T extends string>` | `{ label, options: { value: T; label; icon?; disabled?; disabledReason? }[], value, onChange, size: 'sm' \| 'md' }`. `role="radiogroup"`, flechas; el indicador se desliza con `translate` (`transition-[translate]`). |
| `Field` | `{ id, label, required?: boolean, help?, error?, children: (fieldProps: { id; 'aria-describedby'?; 'aria-invalid'?; required? }) => ReactNode }`. Etiqueta visible y "(obligatorio)" en texto. |
| `TextInput`, `TextArea`, `Select`, `Checkbox`, `RadioGroup`, `CheckboxGroup` | Controlados, con `aria-*` desde `Field`. `TextArea` acepta `mono` (Fira Code). |
| `SearchableList<T>` | `{ label, placeholder, query, onQueryChange, groups: { id; label; items: T[] }[], getItemId, isItemDisabled?, getDisabledReason?, renderItem, onSelect, emptyMessage, autoFocus? }`. *Combobox* con `aria-controls`, `aria-activedescendant` y `listbox` agrupado; flechas, `Enter`. |
| `EmptyState` | `{ icon, title, body, actions?, tone?: 'neutral' \| 'error' }` |
| `Kbd` | `{ keys: readonly string[] }` |

### 9.7 i18n: un archivo por feature

`apps/web/src/i18n/es.ts` (U1) deja los mensajes actuales como `coreMessages` y arma `messages`:

```ts
import { coreMessages } from './es/core';               // los mensajes de hoy, sin cambios de clave
import { uiMessages } from './es/ui';
import { catalogMessages } from './es/catalog';
import { flowEditorMessages } from './es/flow-editor';
import { flowPanelMessages } from './es/flow-panel';
import { flowInspectorMessages } from './es/flow-inspector';
import { boardConversionMessages } from './es/board-conversion';
import { workspaceMessages } from './es/workspace';

export const messages = {
  ...coreMessages, ...uiMessages, ...catalogMessages, ...flowEditorMessages, ...flowPanelMessages,
  ...flowInspectorMessages, ...boardConversionMessages, ...workspaceMessages,
} as const;
export type MessageKey = keyof typeof messages;
export * from './es/core-labels';        // industryLabels, stickyColorLabels, canvasAriaLabels… (los Record de hoy)
export * from './es/flow-vocabulary';
```

Cada archivo por feature exporta `export const xMessages = { … } as const satisfies Record<\`<prefijo>.${string}\`, string>;`. Así dos unidades nunca tocan el mismo archivo. `messages.test.ts` (U1) verifica que no haya claves repetidas entre módulos.

| Archivo | Prefijo | Dueño | Contenido |
|---|---|---|---|
| `es/core.ts`, `es/core-labels.ts` | los actuales | U1 | Mensajes y `Record` de hoy, movidos sin cambios |
| `es/flow-vocabulary.ts` | sin claves | U1, completo | `nodeCategoryLabels: Record<NodeCategory, string>` (Disparador · Acción · Lógica · Persona · Datos · Subproceso), `stepStatusLabels: Record<StepStatus, string>` (Documentación · A automatizar · En construcción · Automatizado · Esperando a una persona · Con problemas), `diagnosticSeverityLabels`, `workspaceViewLabels: Record<'board' | 'flow', string>` (Negocio · Técnica; es la misma unión que `WorkspaceView`, que U5 define después), `diagnosticMessages: Record<FlowDiagnosticCode, string>` (§6.9), `parameterFormatMessages: Record<StringFormat, string>`, `parameterTypeLabels` (texto · número · número entero · sí o no · una lista · un grupo de campos), `expressionSyntaxReasonLabels: Record<ExpressionSyntaxReason, string>` (§10.15), `expressionLimitLabels` (`length` "más de {max} caracteres", `depth` "más de {max} niveles anidados", `interpolations` "más de {max} expresiones"), `diagnosticHints.didYouMean` ("¿Quisiste decir «{suggestion}»?"), `fieldFallbackLabel` ("Este campo") |
| `es/ui.ts` | `ui.` | U5 | Textos de las primitivas y de la carga de flujos |
| `es/catalog.ts` | `catalog.` | U5 | Carga del catálogo y búsqueda |
| `es/flow-editor.ts` | `flowEditor.` (+ `flowCanvasAriaLabels`) | U6 | Lienzo, tarjetas, paleta, conexiones, acciones |
| `es/flow-panel.ts` | `flowPanel.` | U6 | Problemas, pendientes, lista de pasos |
| `es/flow-inspector.ts` | `inspector.` (+ `expressionFunctionLabels: Record<ExpressionFunctionName, string>`) | U7 | Inspector |
| `es/board-conversion.ts` | `conversion.` | U8 | Estados en el tablero, convertir, pedido |
| `es/workspace.ts` | `workspace.` | U8 | Cambio de vista, selector de proceso, estados de la vista técnica |

`i18n/t.ts` (U1) extrae `interpolate(template: string, params?: Record<string, string | number>): string`, que usa `t()`.

`i18n/describe-diagnostic.ts` (U1):

```ts
/** Texto de un diagnóstico. params ganan sobre context. Resuelve: FLOW_PARAMETER_FORMAT por format, FLOW_PARAMETER_TYPE
 *  y _ALWAYS_TEXT con parameterTypeLabels, FLOW_EXPRESSION_SYNTAX con expressionSyntaxReasonLabels, FLOW_EXPRESSION_LIMIT con
 *  expressionLimitLabels, y suma didYouMean si hay params.suggestion. Sin field en context, usa fieldFallbackLabel. */
export function describeDiagnostic(diagnostic: FlowDiagnostic, context?: { readonly field?: string; readonly node?: string }): string;
```

### 9.8 Tokens y CSS

U1 agrega en `styles/index.css` (con su versión oscura y su mapeo en `@theme inline`) e importa dos hojas por feature al principio del archivo (`@import './flow-canvas.css';` y `@import './board-steps.css';`, después de las de Tailwind y xyflow). Contrastes medidos:

| Token | Claro | Oscuro | Uso | Contraste |
|---|---|---|---|---|
| `--warning` | `#b45309` | `#fbbf24` | Ícono y texto de advertencia | 5,02 : 1 sobre blanco · 8,76 : 1 sobre `#1e293b` |
| `--warning-tint` | `#fffbeb` | `#3a2a0c` | Fondo de advertencia | `--warning` encima: 4,84 : 1 · 8,30 : 1 |
| `--danger-tint` | `#fef2f2` | `#3b1219` | Fondo de campo inválido | `--danger` encima: 5,91 : 1 · 5,90 : 1 |
| `--category-trigger` | `#7c3aed` | igual | Baldosa de disparador | blanco 5,70 : 1 |
| `--category-action` | `#2563eb` | igual | Acción | 5,17 : 1 |
| `--category-logic` | `#a16207` | igual | Lógica | 4,92 : 1 |
| `--category-human` | `#be185d` | igual | Persona | 6,04 : 1 |
| `--category-data` | `#0e7490` | igual | Datos | 5,36 : 1 |
| `--category-subprocess` | `#475569` | igual | Subproceso | 7,58 : 1 |
| `--category-foreground` | `#ffffff` | igual | Ícono sobre la baldosa | — |
| `--flow-canvas` | `#f8fafc` | `#0f172a` | Fondo del lienzo técnico | — |
| `--flow-dot` | `#cbd5e1` | `#334155` | Grilla (decorativa) | — |
| `--flow-edge` | `#64748b` | `#94a3b8` | Conexión | 4,55 : 1 · 6,96 : 1 (más de 3 : 1) |

Clases resultantes: `bg-category-<cat>`, `text-category-foreground`, `text-warning`, `bg-warning-tint`, `bg-danger-tint`, `bg-flow-canvas`, `stroke-flow-edge`. Keyframes nuevos en `index.css`: `nf-sheet-in` / `nf-sheet-out` (`translate` de 12 px en Y + opacidad) y `nf-attention` (un anillo en `::after` que pasa de `scale: 1.08` y opacidad 1 a `scale: 1` y opacidad 0 en 1,2 s). Todas las entradas con `animation-fill-mode: backwards`.

`styles/flow-canvas.css` (U6) es CSS plano: redefine `--xy-*` dentro de `.react-flow.nf-flow-canvas` con los tokens del tema (`--flow-canvas`, `--flow-dot`, `--flow-edge`, `--surface`, `--border`, `--primary`). Como xyflow se importa antes, gana a sus valores de `.react-flow.dark` con la misma especificidad. Incluye el nivel de detalle reducido (`[data-lod='low']`). `styles/board-steps.css` (U8) tiene los estilos de la insignia del paso y del chip de cobertura.

### 9.9 Contratos de los componentes que se componen (W3 → W4)

```ts
// ---- U6: features/flow-editor/model ----
export type NodeIssueSummary = { readonly errors: number; readonly warnings: number };
export class FlowValidationService {
  constructor(options: {
    store: FlowStore; catalog: CatalogIndex; getBoardContext: () => BoardContext | undefined;
    debounceMs?: number;   // 120
    schedule?: (callback: () => void, ms: number) => () => void;
  });
  readonly subscribe: (listener: () => void) => () => void;
  readonly getSnapshot: () => FlowValidationResult;   // el primero se calcula en el constructor
  /** Misma referencia si no cambió; EMPTY_SUMMARY compartido si no hay issues. */
  getNodeSummary(nodeId: NodeId): NodeIssueSummary;
  refresh(): void;       // cuando cambia el tablero
  dispose(): void;
}
export function useFlowValidation(service: FlowValidationService): FlowValidationResult;
export function useNodeIssueSummary(service: FlowValidationService, nodeId: NodeId): NodeIssueSummary;
export function buildBoardContext(board: BoardSnapshot, processId: ProcessId): BoardContext;

export const GRID = 16; export const NODE_WIDTH = 248; export const NODE_BASE_HEIGHT = 88; export const PORT_ROW_HEIGHT = 24;
export function snapToGrid(point: FlowPosition): FlowPosition;
/** A la derecha del origen (x + NODE_WIDTH + 96), con y según el índice de la salida; baja de a 128 px si se superpone. */
export function placeAfter(source: FlowNode, outputIndex: number, outputCount: number, nodes: readonly FlowNode[]): FlowPosition;
export function placeNear(center: FlowPosition, nodes: readonly FlowNode[]): FlowPosition;
/** La posición relativa del elemento en su marco × 1,25: el primer armado se parece al tablero. */
export function placeForElement(geometryInFrame: Geometry, nodes: readonly FlowNode[]): FlowPosition;
export type Direction = 'left' | 'right' | 'up' | 'down';
/** right: destinos de sus salidas (el de menor y); left: orígenes; up/down: el más cercano en la misma columna
 *  (|Δx| < NODE_WIDTH) y, si no hay, el más cercano en ese semiplano. Desempate por id. */
export function neighborInDirection(definition: FlowDefinition, fromId: NodeId, direction: Direction): NodeId | null;

export function addNodeOfType(store: FlowStore, catalog: CatalogIndex, nodeType: CatalogNodeType,
  placement: { position: FlowPosition; connectFrom?: PortRef }): Result<{ nodeId: NodeId; edgeId: EdgeId | null }, ConnectRejection | FlowWriteError['code']>;
export function connectPorts(store: FlowStore, catalog: CatalogIndex, source: PortRef, target: PortRef, surface?: EditSurface): Result<EdgeId, ConnectRejection | FlowWriteError['code']>;
/** Borra con aviso "Deshacer" (useToast) y devuelve lo que borró. */
export function deleteWithUndo(store: FlowStore, selection: { nodeIds: readonly NodeId[]; edgeIds: readonly EdgeId[] },
  showToast: ShowToast): { removedNodes: number; removedEdges: number; unboundElementIds: readonly string[] };

export type PendingItem =
  | { readonly kind: 'automationRequest'; readonly elementId: string; readonly label: string; readonly note?: string; readonly requestedAt: string }
  | { readonly kind: 'orphanBinding'; readonly elementId: string; readonly nodeIds: readonly NodeId[]; readonly reason: 'elementMissing' | 'elementOutsideProcess' | 'elementIsFrame' | 'nodesMissing' }
  | { readonly kind: 'stepInProgress'; readonly elementId: string; readonly label: string; readonly nodeIds: readonly NodeId[]; readonly errorCount: number };
export function computePendingItems(input: { board: BoardSnapshot; flow: FlowSnapshot; processId: ProcessId; validation: FlowValidationResult }): readonly PendingItem[];

// ---- U6: componentes ----
export type FlowFocusRequest = { readonly nodeIds: readonly NodeId[]; readonly select: boolean; readonly nonce: number };
export type FlowCanvasProps = {
  store: FlowStore; catalog: CatalogIndex; validation: FlowValidationService;
  bindingLabels: ReadonlyMap<NodeId, string>;
  selectedNodeIds: readonly NodeId[];
  focusRequest: FlowFocusRequest | null;
  readOnly: boolean;
  hasConvertibleSteps: boolean;
  initialViewport: Viewport | null;
  onViewportChange: (viewport: Viewport) => void;
  onSelectionChange: (nodeIds: readonly NodeId[]) => void;
  onOpenInspector: (nodeId: NodeId) => void;
  onOpenConnections: (nodeId: NodeId, port?: string) => void;
  onShowInBoard: (elementId: string) => void;
  onRequestPalette: (request: PaletteRequest) => void;
  onConvertFromBoard: () => void;
};
export type PaletteRequest =
  | { readonly kind: 'add' }
  | { readonly kind: 'addTrigger' }
  | { readonly kind: 'after'; readonly source: PortRef; readonly sourceLabel: string; readonly portLabel: string };
export type PaletteAction = 'fitView' | 'showProblems' | 'goToBoard' | 'connectExisting';
export type PaletteResult =
  | { readonly kind: 'nodeType'; readonly nodeType: CatalogNodeType }
  | { readonly kind: 'goToNode'; readonly nodeId: NodeId }
  | { readonly kind: 'action'; readonly action: PaletteAction };
export type NodePaletteProps = {
  request: PaletteRequest; catalog: CatalogIndex; nodes: readonly FlowNode[]; hasTrigger: boolean;
  onChoose: (result: PaletteResult) => void; onClose: () => void;
};
/** Lista de tipos reutilizable (la usa también el diálogo de conversión del tablero). */
export type NodeTypeListProps = {
  label: string; catalog: CatalogIndex; query: string; onQueryChange: (query: string) => void;
  suggestions?: readonly CatalogMatch[]; suggestionsLabel?: string; describeSuggestion?: (match: CatalogMatch) => string;
  excludeCategories?: readonly NodeCategory[];
  onChoose: (nodeType: CatalogNodeType) => void; autoFocus?: boolean; emptyMessage: string;
};
export type ConnectionsDialogProps = { store: FlowStore; catalog: CatalogIndex; nodeId: NodeId; initialPort?: string; initialTab?: 'list' | 'connect'; onClose: () => void };
/** Se dibuja en la barra superior con un portal. */
export type FlowActionsProps = { errorCount: number; warningCount: number; onShowProblems: () => void };
export type DiagnosticsTab = 'problems' | 'pending' | 'steps';
export type DiagnosticsPanelProps = {
  snapshot: FlowSnapshot; catalog: CatalogIndex; validation: FlowValidationResult; pending: readonly PendingItem[];
  expanded: boolean; tab: DiagnosticsTab;
  onExpandedChange: (expanded: boolean) => void; onTabChange: (tab: DiagnosticsTab) => void;
  onGoToNode: (nodeId: NodeId, parameterPath?: ParameterPath) => void;
  onGoToEdge: (edgeId: EdgeId) => void;
  onApplyFix: (fix: DiagnosticFix) => void;
  onShowInBoard: (elementId: string) => void;
  onConvertElement: (elementId: string) => void;
  onOpenConnections: (nodeId: NodeId) => void;
};

// ---- U7: features/flow-editor/inspector ----
export type InspectorTab = 'parameters' | 'data' | 'settings';
export type InspectorFocus = { readonly parameterPath?: ParameterPath; readonly tab?: InspectorTab; readonly nonce: number };
export type NodeInspectorProps = {
  presence: PresenceState;
  store: FlowStore; catalog: CatalogIndex; validation: FlowValidationResult;
  nodeId: NodeId;
  board: {
    readonly label: (elementId: string) => string | undefined;
    readonly unboundSteps: readonly { readonly id: string; readonly label: string }[];
    readonly suggestedEdges: readonly SuggestedEdge[];
  };
  focus: InspectorFocus | null;
  readOnly: boolean;
  onClose: () => void;                       // devuelve el foco al nodo
  onShowInBoard: (elementId: string) => void;
  onDeleteNode: (nodeId: NodeId) => void;
  onOpenConnections: (nodeId: NodeId) => void;
};
export type SelectionSummaryProps = { count: number; readOnly: boolean; onDelete: () => void; onClear: () => void };

// ---- U8: tablero ----
export type BoardHistory = { readonly canUndo: boolean; readonly canRedo: boolean; undo(): void; redo(): void };
export type StepBadgeInfo = {
  readonly status: StepStatus; readonly category?: NodeCategory; readonly processId: ProcessId;
  readonly nodeIds: readonly NodeId[]; readonly errorCount: number;
};
export type BoardCanvasProps = {
  store: BoardStore;
  focusRequest: FocusRequest | null;      // FocusRequest suma `select?: boolean`
  onOpenAssistant: () => void;
  history?: BoardHistory;                 // por defecto, la del store
  steps?: BoardStepsApi | null;           // sin esto, el tablero se ve como hoy
  initialViewport?: Viewport | null;
  onViewportChange?: (viewport: Viewport) => void;
  onSelectionChange?: (elementIds: readonly string[]) => void;
};
export type BoardStepsApi = {
  readonly subscribe: (listener: () => void) => () => void;
  getStatus(elementId: string): StepBadgeInfo | null;          // misma referencia mientras no cambie; null = documentación o cargando
  getCoverage(frameId: string): { readonly inProgress: number; readonly steps: number } | null;
  convert(elementId: string): void;
  requestAutomation(elementId: string): void;                   // abre el popover
  showInTechnicalView(elementId: string): void;
  openProcessFlow(frameId: string): void;
};
```

### 9.10 Composición (`HomeScreen` y `TechnicalView`, U8)

- `HomeScreen` crea en `useState(() => …)`: el `FlowDocumentRegistry` (con `indexedDbFlowPersistence`), el `UndoCoordinator` (registra `boardStore.undoTarget()`) y el `StepStatusStore`. Envuelve todo en `NodeCatalogProvider` (`localNodeCatalogSource`) y `FlowRegistryProvider`. El `StepStatusStore` se conecta en un efecto con limpieza.
- Cada vista tiene **su** `ReactFlowProvider`: el tablero, alrededor de `BoardCanvas`; la técnica, dentro de `TechnicalView`, que se monta con `key={processId}`.
- Solo lectura según `useMediaQuery('(min-width: 1024px)')`; "Técnica" deshabilitada con `useMediaQuery('(min-width: 768px)')` en falso.
- `TechnicalView` crea el `FlowValidationService` en `useState(() => …)` y lo libera en la limpieza de un efecto; se suscribe a `boardStore` y llama a `service.refresh()` desde el callback.

```ts
// features/board/conversion/step-status-store.ts
export class StepStatusStore {
  constructor(options: { registry: FlowDocumentRegistry; boardStore: BoardStore; undo: UndoCoordinator; getCatalog: () => CatalogIndex | null });
  /** Se suscribe al tablero; por cada marco retiene su flujo, registra su undoTarget('board') y recalcula. Devuelve la limpieza. */
  connect(): () => void;
  setCatalog(catalog: CatalogIndex | null): void;
  readonly api: BoardStepsApi;            // convert/requestAutomation/showInTechnicalView los delega a callbacks
  setActions(actions: { convert(elementId: string): void; requestAutomation(elementId: string): void; showInTechnicalView(elementId: string): void; openProcessFlow(frameId: string): void }): void;
}

// features/flow-editor/TechnicalView.tsx
export type TechnicalViewProps = {
  processId: ProcessId;                    // ya resuelto y existente en el tablero
  boardStore: BoardStore;
  focusNodeId: NodeId | null;
  readOnly: boolean;
  topBarSlot: HTMLElement | null;
  initialViewport: Viewport | null;
  onViewportChange: (viewport: Viewport) => void;
  onSelectNode: (nodeId: NodeId | null) => void;   // la URL se actualiza con replace
  onShowInBoard: (elementId: string) => void;
  onGoToBoard: () => void;
};
```

---

## 10. Experiencia, pantalla por pantalla

### 10.1 Barra superior (las dos vistas)

```text
┌──────────────────────────────────────────────────────────────────────────────────────────────┐
│ ◆ NodeInfinite │ (PM) Peluquería Marta │ [▤ Negocio │ ⚙ Técnica] │ Proceso [● Turnos y reservas · 3 nodos ▾] │
│                                         ⊗ 2 errores · ⚠ 1   [▷ Probar] [⇪ Publicar · 2]   ☾   [Asistente] │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```

- **Cambio de vista** (`ViewSwitch`): `<nav aria-label="Vista">` con dos enlaces (`href` con la ruta; el clic navega con `pushState`), con aspecto de control segmentado. El activo lleva `aria-current="page"`, `bg-primary-tint text-primary`, y un indicador que se desliza con `translate` en 200 ms `--ease-out`. Ícono y texto: `StickyNote` «Negocio» y `Workflow` «Técnica». Por debajo de 768 px, «Técnica» queda con `aria-disabled="true"` y el tooltip «La vista técnica necesita una pantalla más grande».
- **Selector de proceso** (`ProcessSelector`, solo en la vista técnica): `<select>` nativo de hasta 280 px, con la etiqueta visible «Proceso» y el punto del color del proceso (`hueFor(id, PROCESS_HUES)`: U8 mueve `FRAME_HUES` de `nodes.tsx` a `shared/palette.ts` como `PROCESS_HUES`, así el marco y el selector usan el mismo color) al costado. Opciones: los marcos del tablero, en orden alfabético (`localeCompare('es')`), como «Turnos y reservas · 3 nodos»; un título vacío es «Proceso sin nombre». Elegir navega a `/p/:id/flow`.
- **A qué proceso lleva «Técnica»:** (1) el del elemento o marco seleccionado en el tablero; (2) el de la ruta; (3) el último abierto (`localStorage nodeinfinite.flow.lastProcessId`), si todavía existe; (4) el primero alfabético; (5) si no hay marcos, el estado «Sin procesos».
- **«Negocio»** navega a `/p/:id/board` y encuadra el marco del proceso.
- **Acciones de la vista técnica** (`FlowActions`, por portal en el espacio que reserva la barra):
  - Resumen de problemas: botón fantasma «2 errores · 1 advertencia» con `CircleX` (`text-danger`) y `TriangleAlert` (`text-warning`); con 0, `CircleCheck` y «Sin problemas». Abre el panel inferior en Problemas.
  - «Probar» (secundario, `Play`) y «Publicar · 2» (primario, `Upload`, con la cantidad de errores): `aria-disabled="true"`, tooltip y, al activarlos, el aviso «Probar y publicar van a estar disponibles cuando NodeInfinite tenga servidor.»
- **Asistente:** el botón aparece solo en la vista negocio (como hoy).
- **Cámara:** la vista negocio recuerda su viewport en memoria al cambiar de vista; la técnica, uno por proceso.

### 10.2 Disposición de la vista técnica (≥ 1024 px)

```text
┌──────────────────────────────────────────────────────────────┬──────────────────────┐
│ [+ Agregar nodo  Ctrl K] [↶] [↷] │ [⤢ Ver todo]               │ INSPECTOR (384 px)   │
│                                                              │ (con 1 nodo          │
│             LIENZO · puntos cada 16 px · grilla              │  seleccionado)       │
│                                                              │                      │
│ [− + ⤢]                                         [minimapa]   │                      │
├──────────────────────────────────────────────────────────────┴──────────────────────┤
│ ⊗ Problemas 2 · ⚠ 1  │  Pendientes 3  │  Lista de pasos                        [⌃]  │
└─────────────────────────────────────────────────────────────────────────────────────┘
```

- **Lienzo:** `ReactFlow` con la clase `nf-flow-canvas`, `forceColorMode={theme}` (D16), `ariaLabelConfig={flowCanvasAriaLabels}`, `aria-label` «Flujo de «Turnos y reservas»», `snapToGrid` con `snapGrid [16, 16]`, `connectionMode` estricto, `disableKeyboardA11y` (el teclado lo maneja el lienzo, §10.9), `nodesFocusable`, `edgesFocusable={false}`, `deleteKeyCode={null}`, `onlyRenderVisibleElements` con más de 100 nodos, `minZoom 0.2`, `maxZoom 2`. Conexiones curvas con flecha.
- **Barra del lienzo** (`Panel` arriba a la izquierda): «Agregar nodo» con el atajo, Deshacer, Rehacer y «Ver todo». Abajo, `Controls` a la izquierda y `MiniMap` a la derecha (el color de cada nodo, el de su categoría).
- **Inspector:** panel derecho de 384 px que entra con `nf-panel-in` y sale con `nf-panel-out` (`usePresence`). Desde 1280 px empuja al lienzo; entre 1024 y 1279 px se superpone (`z-(--z-index-panel)`). Con varios nodos seleccionados muestra el resumen de la selección (§10.6).
- **Panel inferior:** barra de 40 px siempre visible con tres pestañas y un botón para expandir (`aria-expanded`). Expandido mide 260 px, entra con `nf-sheet-in` y es una `<section aria-label="Diagnósticos">`.
- **Encabezado accesible:** `<h1 class="sr-only" tabIndex={-1}>` «Vista técnica: «Turnos y reservas»», que recibe el foco al entrar a la vista.
- **Entre 768 y 1023 px:** banner «Para editar el flujo, usá una pantalla de 1024 px o más.»; nada se arrastra ni se conecta; el inspector y los diálogos quedan en solo lectura; el panel inferior sigue disponible.

### 10.3 Tarjeta de nodo (`FlowNodeCard`)

```text
          ┌──────────────────────────────────────────┐
    ○ ─── │ [▣]  Enviar recordatorio            ⊗ 2  │   baldosa · label · diagnóstico
 Entrada  │      Enviar email                        │   tipo, en texto secundario
          │ 🔗 Paso: «Le confirmo el horario»        │   vínculo (si tiene)
          │                                   Sí ─── ○ (+)
          │                                   No ─── ○ (+)
          │                 Salida que ya no existe  ◌     puerto fantasma (borde punteado --danger)
          └──────────────────────────────────────────┘
```

- **Medidas:** 248 px de ancho (`NODE_WIDTH`), padding 12 px, radio 8 px, `bg-surface border border-border shadow-raised`. Seleccionada: `ring-2 ring-ring ring-offset-2 ring-offset-flow-canvas`. Hover: se eleva 1 px con más sombra en 150 ms (`transition-[translate,box-shadow]`).
- **Contenido:**
  - `CategoryTile` de 36 px (`--category-<cat>`, ícono blanco del tipo).
  - Label en 14 px semibold, hasta dos líneas; abajo, el tipo (`display.name`) en 12 px `text-muted-foreground`.
  - Diagnóstico arriba a la derecha: con errores, `CircleX` `text-danger` y la cantidad; solo advertencias, `TriangleAlert` `text-warning`. Siempre con texto para lectores de pantalla («2 errores»). Entra con `nf-pop` al aparecer. La tarjeta lee su resumen con `useNodeIssueSummary` (no se vuelven a dibujar las demás).
  - Vínculo: `Link` y «Paso: «…»» en 12 px (de `bindingLabels`).
  - Desactivado: opacidad 60 % y badge «Desactivado» con `CircleSlash`.
  - Tipo que no está en el catálogo: baldosa slate con `CircleHelp` y «Tipo no disponible: core.foo · v3»; sus puertos salen de las conexiones existentes.
- **Disparadores:** lado izquierdo redondeado y sin puerto de entrada (la forma marca la diferencia, no solo el color).
- **Puertos:** entrada a la izquierda; salidas a la derecha, una fila de 24 px por salida con su etiqueta en 12 px si hay más de una. Punto de 12 px (`bg-surface border-2 border-control-border`; conectado, relleno `--primary`), zona táctil de 28 px, ids `in:<puerto>` y `out:<puerto>`, `aria-label` «Salida «Sí» de «¿Hay lugar?»». La salida `error` va en `--danger`. Cuando cambian los puertos dinámicos, la tarjeta llama a `updateNodeInternals(id)` en un efecto (no es setState).
- **Puerto fantasma:** una conexión que sale de (o llega a) un puerto que ya no existe se dibuja sobre un punto de borde punteado `--danger` con «Salida que ya no existe». El problema `FLOW_EDGE_UNKNOWN_PORT` ofrece «Quitar conexión».
- **Botón «+» de cada salida:** círculo de 20 px, a 16 px del punto, `aria-label` «Agregar un nodo después de «¿Hay lugar?» (salida «Sí»)». Se ve con hover, selección o foco dentro del nodo; `tabIndex={0}` solo si el nodo está seleccionado. Abre la paleta en modo «después de» (§10.4), que incluye «Conectar con un nodo que ya existe…».
- **Barra del nodo seleccionado** (`NodeToolbar` arriba): «Abrir» (Enter), «Conexiones…», «Ver en el tablero» (si está vinculado) y «Eliminar» (Supr), como `IconButton` con tooltip.
- **Nombre accesible** (`ariaLabel`): «Enviar recordatorio, Enviar email (Acción). Clave: enviar_recordatorio. 2 errores.». `domAttributes`: `{ 'aria-roledescription': 'nodo', 'aria-describedby': '<id de la ayuda de teclado>' }`.
- **Detalle reducido** con zoom < 0,45: el lienzo pone `data-lod="low"` (selector `useStore((s) => s.transform[2] < 0.45)` de xyflow: solo cambia al cruzar el umbral). El CSS oculta tipo, vínculo, etiquetas de puertos y «+».
- **Entrada:** `nf-pop` solo para los nodos recién creados en la sesión (marca `entering` en los datos, que se limpia a los 400 ms). Nunca al cargar ni al volver a dibujar por el *scroll* virtual.

### 10.4 Agregar nodos: paleta (`NodePalette`)

```text
┌ Agregar nodo ─────────────────────────────────────────── [×] ┐
│ [🔍 Buscá qué tiene que hacer: email, esperar, decidir…     ] │
│ SUGERIDOS                                                     │
│  [▣] Enviar email · Envía un correo electrónico.           ⏎ │
│ DISPARADORES                                                  │
│  [▣] Disparador manual · Lanzar a mano.                       │
│ IR A UN NODO                                                  │
│  [▣] Recibir turno · recibir_turno                            │
│ ACCIONES                                                      │
│  ⤢ Ver todo · ⊗ Ver problemas · ▤ Ir a la vista negocio       │
│ ↑↓ para moverte · Enter para elegir · Esc para cerrar         │
└───────────────────────────────────────────────────────────────┘
```

- **Se abre** con `Ctrl/Cmd + K` (en cualquier lugar de la vista, salvo con un diálogo abierto o en un campo de texto), con «Agregar nodo», con el «+» de una salida (modo «después de») y con «Agregar un disparador» (modo disparador).
- **Estructura:** `Dialog` de 560 px con `SearchableList`; cada categoría es un `role="group"` con su título; cada fila tiene baldosa, nombre, descripción en una línea y las keywords que coinciden en negrita.
- **Según el modo:**
  - «después de»: título «Después de «¿Hay lugar?» · Sí»; sin disparadores ni «Ir a un nodo»; en Acciones, «Conectar con un nodo que ya existe…» (abre «Conexiones…» en la pestaña Conectar con ese puerto).
  - disparador: solo disparadores.
  - normal: si el flujo no tiene disparador, los disparadores van primero; con texto, arriba «Sugeridos» (los 5 mejores de `searchCatalog`) y abajo todo por categoría, «Ir a un nodo» (por label y clave) y «Acciones».
- **Al elegir un tipo** (`addNodeOfType`): en modo «después de», `placeAfter` y conexión desde ese puerto; con `Ctrl+K` y un único nodo seleccionado con una sola salida, igual desde esa salida; si no, al centro de la vista (`placeNear` con `screenToFlowPosition`). Después: se cierra la paleta, se selecciona el nodo, la cámara lo centra (`setCenter`, 300 ms; 0 con movimiento reducido), se abre el inspector en Parámetros con el foco en el primer campo y aparece el aviso «Nodo «Enviar email» agregado» con «Deshacer».
- **Sin resultados:** «No encontramos «xyz». Probá con otras palabras, como «email», «esperar» o «decidir».» **Catálogo cargando:** tres filas *skeleton*. **Error:** «No se pudo cargar el catálogo de nodos» con «Reintentar».

### 10.5 Conectar y desconectar

- **Arrastrando** de una salida a una entrada: `isValidConnection` usa `checkConnection`; una conexión inválida no se dibuja y se anuncia el motivo («Esa conexión formaría un ciclo: los flujos no vuelven atrás.»).
- **Sin arrastrar** (WCAG 2.5.7): «Conexiones…» (barra del nodo, inspector, lista de pasos o «Conectar con un nodo que ya existe…» de la paleta) abre `ConnectionsDialog`:
  1. **Conexiones:** las de entrada y salida del nodo («Sale por «Sí» hacia «Enviar email»»), cada una con «Quitar».
  2. **Conectar con…:** un `SegmentedControl` con las salidas (si hay más de una) y un `SearchableList` de nodos con entrada. Los que no se pueden elegir quedan con `aria-disabled` y su motivo: «Formaría un ciclo», «Ya está conectado», «Es el mismo nodo», «Es un disparador». `Enter` conecta, con el aviso «Conectado: «A» → «B»» y «Deshacer».
- **Quitar** una conexión: desde el diálogo, la lista de pasos o un problema; con aviso y «Deshacer». Las conexiones no reciben foco con `Tab`: las alternativas cubren su manejo.

### 10.6 Inspector (`NodeInspector`)

```text
┌─────────────────────────────────────────────┐
│ [▣] [ Enviar recordatorio              ] [×]│  label editable
│     Enviar email · Acción                   │
│     Envía un email a «Email · de Recibir turno»   resumen de negocio
│     Clave: enviar_recordatorio  [Cambiar]   │
├ [Parámetros ⊗2] [Datos] [Configuración] ────┤
│ Para (obligatorio)          [Fijo│Expresión]│
│ ┌─────────────────────────────────────────┐ │
│ │{{ nodes.recibir_turno.output.email }}   │ │  Fira Code 14 px
│ └─────────────────────────────────────────┘ │
│ [▣ Email · de «Recibir turno»]  [⊕ Insertar dato]
│ ⊗ «Para» tiene que ser un email válido.     │
│ Credencial SMTP [Disponible con el servidor ▾] (deshabilitado)
│ ▸ Opciones avanzadas                        │
├─────────────────────────────────────────────┤
│ 🔗 Paso del tablero: «Le confirmo el horario»│
│    [Ver en el tablero] [Desvincular]        │
│ En el tablero, este paso sigue a «Reviso la agenda». [Conectar]
│ [🗑 Eliminar nodo]                           │
└─────────────────────────────────────────────┘
```

- **Contenedor:** `<aside aria-label="Inspector del nodo">`. `Esc` devuelve el foco a la tarjeta del nodo.
- **Encabezado:**
  - **Label:** `TextInput` sin borde, `aria-label` «Nombre del nodo»; guarda con cada cambio (deshacer los agrupa). Si queda vacío al salir, vuelve al anterior con «El nombre no puede quedar vacío».
  - **Resumen de negocio:** `renderBusinessSummary`, con las expresiones descritas como chips.
  - **Clave:** en Fira Code con «Cambiar». En edición: input que valida mientras se escribe («Usá minúsculas, números y guiones bajos, por ejemplo recibir_turno» / «Ya la usa «X»»), la **vista previa** «Se van a actualizar 3 referencias en 2 nodos» (de `planNodeKeyRename`, sin aplicar) y, si la clave derivada del label es distinta y está libre, «Usar «enviar_recordatorio»». `Enter` o «Cambiar clave» aplica `applyNodeKeyRename` en una transacción; aviso «Clave cambiada · se actualizaron 3 referencias» con «Deshacer» (y «· 1 expresión con errores no se pudo revisar» si hubo salteadas). `Esc` cancela.
- **Pestañas** (`Tabs`): **Parámetros** (con el contador de errores del nodo), **Datos** y **Configuración**.
- **Parámetros: formulario generado** (`schema-form-model.ts`, puro: schema → lista de descriptores de campo):

  | Schema | Control |
  |---|---|
  | string | `TextInput` (`type`/`inputMode` según `format`) |
  | string con `widget: textarea` o `maxLength > 200` | `TextArea` (3 a 12 filas) |
  | string con `widget: code` | `TextArea mono` |
  | string con `enum` | `Select` nativo, o `RadioGroup` con `widget: radio` |
  | string `date-time` | `datetime-local`; convierte a ISO con la zona del navegador y lo dice en la ayuda |
  | number o integer | `TextInput` con `inputMode` numérico; vacío borra |
  | boolean | `Checkbox` |
  | array de enums | `CheckboxGroup` |
  | array de objetos | `ListField`: tarjetas «Caso 1», «Caso 2» con «Subir», «Bajar» y «Quitar» (sin arrastre) y «Agregar caso» al final; `autoId` con `newId()` |
  | object | `<fieldset>` con su `legend` |
  | cualquier valor (`{}`) | `TextArea mono` en modo Expresión |
  | `widget: hidden` | No se muestra |

  - Cada campo usa `Field`: etiqueta visible, «(obligatorio)» en texto, ayuda (`description`) por `aria-describedby`, error junto al campo con `aria-invalid`. Su contenedor lleva `data-parameter-path="<camino unido con .>"`: con `focus.parameterPath`, el inspector abre la pestaña, despliega «Opciones avanzadas» si hace falta y enfoca ese campo. El error aparece **después de salir del campo**, o enseguida si se llegó desde un problema. Los diagnósticos salen de `validation.byNodeId` filtrados por `parameterPath`; el texto, de `describeDiagnostic` con el título del campo.
  - `showWhen` desmonta el campo mientras no corresponde. `x-ui.advanced` va dentro de «Opciones avanzadas» (`<details>`).
  - **Borrador del campo** (`use-field-draft.ts`): guarda al salir, con `Enter` (una línea) o tras 600 ms sin escribir. Si el valor cambia afuera mientras el campo tiene foco y sin cambios propios, se adopta el nuevo; con cambios propios, gana el local al guardar.
  - **Quitar un caso conectado** (o cualquier cambio que haga desaparecer una salida): `setParameter` con `pruneOutputPorts` de `removedOutputPorts`; aviso «Se quitó «Caso 2» y su conexión» con «Deshacer» (un solo paso).
- **Fijo / Expresión** (`ExpressionField`, solo en campos con `x-expression`): `SegmentedControl` chico, `aria-label` «Modo de «Para»».
  - De Fijo a Expresión: un texto `v` → `{ $expr: v }`; otro tipo → `{ $expr: '{{ ' + JSON.stringify(v) + ' }}' }`; vacío → `{ $expr: '' }`.
  - De Expresión a Fijo: sin interpolaciones, vuelve a ser texto; si es una sola interpolación con un literal, su valor; si no, el `default` o vacío, con el aviso «Se quitó la expresión» y «Deshacer».
  - **Editor:** `TextArea mono` de 1 a 8 filas, `spellCheck={false}`, `aria-autocomplete="list"`, `aria-controls` y `aria-activedescendant`.
  - **Autocompletado:** aparece al escribir `{{` o `.` dentro de una interpolación, o con `Ctrl+Espacio`. Usa `getCompletions` con `completionProviderFor(buildExpressionScope(…))`. *Popover* con `listbox`: flechas, `Enter` o `Tab` acepta, `Esc` cierra. Solo ofrece ancestros, del más cercano al más lejano.
  - **Chips** (debajo del editor, de `describeTemplate`): referencia → baldosa chica del nodo de origen y «Email · de «Recibir turno»» (campo humanizado: `fecha_turno` → «Fecha turno»; `output` solo → «Datos de «X»»; `status` → «Estado de «X»»); expresión compuesta → chip en Fira Code; referencia inválida → chip `bg-danger-tint` con `CircleX` y «Nodo desconocido: x».
  - **Arreglos en el campo:** `FLOW_PARAMETER_LOOKS_LIKE_EXPRESSION` ofrece «Usar como expresión» y `FLOW_EXPRESSION_UNKNOWN_NODE` con sugerencia, «Cambiar a «x»» (`applyDiagnosticFix`).
- **Insertar dato** (`DataPicker`): *popover* con `role="tree"`: los ancestros (`buildExpressionScope`) con su baldosa, label y «a 1 paso» / «a 3 pasos»; adentro, los campos de su salida (`shapeFields`, hasta 4 niveles; las listas ofrecen «[0] primer elemento»). Los que no corren siempre llevan «puede faltar» con ícono y texto. Flechas abren y cierran; `Enter` o clic inserta `{{ nodes.<key>.output.<campo> }}` en el cursor (si el campo estaba en Fijo y es texto, pasa a Expresión conservando el texto). Sin forma conocida: «Todos los datos de «X»». Sin ancestros: «Todavía no hay nodos antes de este. Conectá uno para usar sus datos.»
- **Datos:** estado vacío «Acá vas a ver la entrada y la salida de la última prueba. Las ejecuciones de prueba llegan cuando NodeInfinite tenga servidor.» y, debajo, los campos que se esperan en la salida (`resolveOutputShape`), como árbol de solo lectura.
- **Configuración:**
  - Disparadores: solo «Desactivar este nodo» y el texto «Los disparadores no tienen reintentos ni tiempo máximo.»
  - «Reintentar si falla» (`Checkbox`) → «Intentos» (1 a 10), «Espera entre intentos» (fija / creciente) y «Primera espera (segundos)».
  - «Tiempo máximo (segundos)», opcional.
  - «Si falla» (`RadioGroup`): «Detener el proceso» o «Seguir por la salida «error»» (solo con `supportsErrorPort`). Volver a «Detener» con la salida conectada poda la conexión en la misma transacción, con aviso y «Deshacer».
  - «Desactivar este nodo», con la ayuda «No corre y no se valida.»
  - **Posición:** campos X e Y (alternativa al arrastre de doc 11), alineados a 16.
  - **Efectos reales:** si `sideEffects ≠ none`, la nota «Este nodo tiene efectos reales: por ejemplo, envía emails de verdad.»
  - **Credenciales:** «Credencial SMTP» con un `Select` deshabilitado «Disponible con el servidor».
- **Pie:** vinculado → «Paso del tablero: «…»» con «Ver en el tablero» y «Desvincular» (`unbindElement`, aviso y «Deshacer»); sin vínculo → «No está vinculado a un paso del tablero» con un `Select` de los pasos sin vincular del marco y «Vincular». Si hay `suggestedEdges` del nodo: «En el tablero, este paso sigue a «Reviso la agenda».» con «Conectar» (`checkConnection` + `store.connect`, en `inspector-commands.ts`: el inspector no importa código del lienzo). Al final, «Eliminar nodo» (fantasma de peligro).
- **Varios nodos seleccionados** (`SelectionSummary`): «3 nodos seleccionados» con «Eliminar» (aviso con «Deshacer») y «Quitar selección».

### 10.7 Panel inferior: Problemas, Pendientes y Lista de pasos

- **Problemas:** «Proceso» (los del flujo) y después agrupados por nodo (label y tipo), en el orden de `validation.diagnostics`. Cada fila: ícono de severidad + texto (`describeDiagnostic`) + acciones:
  - nodo: «Ir» (selecciona, abre el inspector en la pestaña que corresponde, enfoca `[data-parameter-path="<path unido con .>"]` y centra la cámara con `fitView({ nodes: [{ id }] })`, 300 ms; 0 con movimiento reducido);
  - conexión: «Ver» y «Quitar conexión»;
  - vínculo: «Ver en el tablero» y «Desvincular»;
  - con `fix`: su botón («Quitar conexión», «Cambiar a «x»», «Usar como expresión», «Editar clave», «Agregar un disparador», «Quitar nodos que no existen»).
  - Sin problemas: `CircleCheck` y «No hay problemas. Cuando haya servidor, este flujo se va a poder publicar.»
  - El cambio de totales se anuncia con `announce()`, agrupado a 1 s: «Diagnósticos: 2 errores, 1 advertencia».
- **Pendientes** (`computePendingItems`; el contador suma los grupos 1 y 2):
  1. **Pedidos de automatización sin vincular:** «Le confirmo el horario · pedido el 26/11», con la nota entre comillas (ícono `WandSparkles` en `text-accent`) y «Convertir» (abre `ConvertElementDialog` con `surface: 'flowEditor'`).
  2. **Vínculos huérfanos:** «El paso del tablero ya no existe» / «El paso quedó fuera del proceso» / «El vínculo apunta a un proceso entero», con «Desvincular» y «Ver en el tablero» (si existe); «Faltan nodos del vínculo», con «Quitar nodos que no existen».
  3. **Pasos en construcción:** «Reviso la agenda → 2 nodos · 1 problema», con «Ver» (selecciona sus nodos y encuadra) y «Ver en el tablero».
- **Lista de pasos** (`StepListView`, la vista de lista de doc 11): una `<table>` en orden topológico (con ciclos, por posición) con las columnas Nodo, Entra desde, Sale hacia (con el puerto), Problemas y Acciones («Abrir» y «Conexiones…»). Navegable con lector de pantalla; es otra alternativa sin arrastre.

### 10.8 Estados vacío, cargando y error

| Situación | Qué se ve |
|---|---|
| No hay marcos en el tablero | `EmptyState` con `Workflow`: «Todavía no hay procesos» · «Los procesos se dibujan en el tablero como marcos. Dibujá uno o pedíselo al asistente, y después automatizalo acá.» · «Ir al tablero» |
| El proceso de la URL ya no es un marco | «Este proceso ya no está en el tablero.» con «Ir al tablero» y el selector. El flujo sigue guardado: si se deshace el borrado del marco, vuelve |
| Cargando el flujo o el catálogo | `role="status"`, `Loader2` girando y «Cargando el flujo…» |
| El catálogo no carga | `EmptyState` de error: «No se pudo cargar el catálogo de nodos» con «Reintentar» |
| Sin almacenamiento | Aviso de advertencia, una vez por sesión: «Este navegador no permite guardar el flujo. Lo que hagas se pierde al cerrar.» |
| Documento de una versión más nueva | Banner: «Este flujo se guardó con una versión más nueva de NodeInfinite. Se muestra solo para leer.» Todo en solo lectura |
| Flujo vacío | Tarjeta centrada (como `EmptyBoardHint`): tres baldosas de categoría unidas por una línea (`nf-draw`); «Este proceso todavía no tiene nodos» · «Empezá por un disparador: es lo que hace arrancar el proceso. O convertí un paso que ya dibujaste en el tablero.» · «Agregar un disparador» (primario) y «Convertir un paso del tablero» (secundario, si hay pasos sin vincular) · «Ctrl K para buscar cualquier nodo» con `Kbd`. Con pedidos: «Hay 2 pedidos de automatización», con enlace a Pendientes |
| Menos de 768 px | «La vista técnica necesita una pantalla más grande.» con «Ir a la vista negocio» |

### 10.9 Teclado (vista técnica)

| Tecla | Acción | Dónde |
|---|---|---|
| `Ctrl/Cmd + K` | Abrir la paleta | En la vista, salvo con un diálogo abierto o en un campo |
| `Ctrl/Cmd + Z` · `Ctrl/Cmd + Y` · `Ctrl/Cmd + Shift + Z` | Deshacer · rehacer (`'flowEditor'`) | Lienzo |
| `Supr` / `Backspace` | Eliminar la selección, con aviso y «Deshacer» | Lienzo |
| `Tab` | Recorre los nodos y pasa de la barra al lienzo y a los paneles | — |
| `Enter` / `Espacio` | Selecciona el nodo enfocado; `Enter` sobre uno seleccionado abre el inspector y enfoca el primer campo | Nodo |
| `←` `→` `↑` `↓` | Mover la selección al vecino (`neighborInDirection`), enfocarlo y seleccionarlo; si queda fuera de la vista, `setCenter` sin cambiar el zoom | Nodo enfocado |
| `Shift` + flechas | Mover los nodos seleccionados 16 px (`store.moveNodes`) | Nodo enfocado |
| `+` / `-` | Acercar / alejar | Lienzo |
| `Esc` | Cerrar diálogo o *popover* → salir del inspector al nodo → limpiar la selección | En ese orden |

- Con `disableKeyboardA11y`, xyflow no maneja `Enter`, `Espacio` ni flechas, y no agrega su región `aria-live`: el lienzo escucha `onKeyDown` en su contenedor y toma el nodo de `event.target.closest('.react-flow__node')?.dataset.id`.
- Una ayuda oculta (`id` referido por `aria-describedby` de cada nodo) dice: «Flechas para moverte entre nodos siguiendo las conexiones. Shift y flechas para mover el nodo. Enter abre el inspector. Suprimir lo elimina.»
- Ningún atajo actúa si el foco está en un campo (`isEditableTarget`).
- El tablero no cambia (D10).

### 10.10 Accesibilidad (WCAG 2.2 AA)

- **Alternativas sin arrastre:** agregar (paleta y «+»), conectar («Conexiones…»), mover (`Shift` + flechas y campos X/Y), reordenar casos («Subir» / «Bajar»), vincular (selector del inspector y diálogo de conversión).
- **Estados** siempre con ícono y texto: diagnósticos de la tarjeta, puertos de error y fantasma, insignias del tablero, campos inválidos.
- **Acciones no disponibles** (Probar, Publicar, «Técnica» en pantallas chicas, «Convertir» fuera de un marco): `aria-disabled="true"`, nunca `disabled` nativo, así el teclado llega y el aviso explica por qué.
- **Foco:** anillo de 2 px `--color-ring` con separación, nunca oculto; el foco vuelve a quien abrió cada diálogo o *popover*.
- **Botones de solo ícono** con `aria-label` y tooltip; íconos decorativos con `aria-hidden`.
- **Una sola región `aria-live`:** la de los avisos, con `announce()` para lo que no lleva aviso visible.
- **Lienzo en español:** `flowCanvasAriaLabels` con «nodo» y «conexión»; handles con `aria-label` por puerto.

### 10.11 Movimiento

| Dónde | Qué | Token |
|---|---|---|
| Cambio de vista | El contenido entra con `nf-enter` | `--duration-base` |
| Indicador del cambio de vista | Se desliza con `translate` | 200 ms `--ease-out` |
| Paleta y diálogos | `nf-enter` | 200 ms |
| Inspector | `nf-panel-in` / `nf-panel-out` | 280 / 200 ms |
| Panel inferior | `nf-sheet-in` / `nf-sheet-out` | `--duration-slow` / `--duration-exit` |
| Nodo nuevo, diagnóstico de la tarjeta, insignia del paso | `nf-pop` | 260 ms `--ease-spring` |
| Cámara («Ver en vista técnica», nodo agregado, «Ir» a un problema) | `fitView` o `setCenter` animado | 400 / 300 ms |
| «Ver en el tablero» y «Ver en vista técnica» | Anillo `nf-attention` sobre el destino | 1,2 s |
| Hover de la tarjeta | Se eleva 1 px con más sombra | 150 ms |

Solo se animan `transform`, `translate`, `scale` y `opacity` (en Tailwind v4, listados en `transition-[translate,scale,…]`). Las entradas usan `backwards`. Con `prefers-reduced-motion`, la cámara salta (`duration: 0` con `prefersReducedMotion()`), `nf-attention` queda como un anillo fijo de 1,2 s y la regla global anula el resto.

### 10.12 Color en el tablero

El tablero es siempre claro, así que sus insignias usan variables fijas:

| Estado | Insignia | Contraste |
|---|---|---|
| Documentación | Sin insignia | — |
| A automatizar | Fondo `--palette-orange-700`, texto `--canvas-on-accent`, `WandSparkles` + «A automatizar» | 5,18 : 1 |
| En construcción | Fondo `--palette-slate-100`, texto `--palette-slate-700`, baldosa de 16 px de la categoría del primer nodo + «En construcción» | 9,45 : 1 |
| Cargando | Sin insignia (no parpadea) | — |

«En construcción» no usa ámbar, para no confundirse con «Esperando» cuando llegue ese estado.

### 10.13 Conversión desde el tablero (vista negocio)

**Barra del elemento** (`ElementToolbar`), para notas, formas y textos:

| Caso | Acciones nuevas |
|---|---|
| Dentro de un marco y sin vincular | «Convertir en paso automatizado» (`Zap`) y «Quiero que esto se haga solo» (`WandSparkles`; `pressed` si ya hay pedido, y entonces su etiqueta es «Quitar el pedido de automatización») |
| Vinculado | «Ver en vista técnica» (`Workflow`) |
| Fuera de un marco | Los dos botones con `aria-disabled`; al activarlos, el aviso «Para automatizarlo, ponelo dentro de un proceso.» |

- **Marco:** su barra suma «Abrir vista técnica». Su encabezado muestra, si hay al menos un paso en construcción, el chip «2 de 5 pasos en construcción» (`Wrench`, colores de la insignia «En construcción»), de `getCoverage`.
- **Insignia del paso:** píldora de 22 px abajo a la izquierda del elemento, a 4 px del borde, 12 px semibold, entra con `nf-pop` al cambiar. Si el catálogo todavía no cargó, «En construcción» usa el ícono `Workflow`. Tooltip con errores: «Falta configurar 2 cosas».
- **Nombre accesible:** `describeElement` (board `flow-adapter.ts`) suma el estado: «Nota: Le confirmo el horario. Estado: En construcción.»

**Diálogo de conversión** (`ConvertElementDialog`, 560 px):

```text
┌ Convertir en paso automatizado ───────────────────────── [×] ┐
│ «Le confirmo el horario» · Proceso «Turnos y reservas»        │
│ [Tipo de paso nuevo] [Usar pasos que ya existen (2)]          │
│ [🔍 Buscá qué tiene que hacer…                              ] │
│ SUGERIDOS PARA ESTE PASO                                      │
│  [▣] Enviar email — Porque el paso habla de «confirmar»    ⏎ │
│  [▣] Tarea humana — Porque el paso habla de «le confirmo»     │
│ ACCIONES · LÓGICA · PERSONA · DATOS · DISPARADORES            │
└───────────────────────────────────────────────────────────────┘
```

- **Lenguaje de negocio:** el diálogo se abre desde la vista negocio y nunca dice «nodo». Los tipos se muestran con su nombre de catálogo («Enviar email»).
- **Sugerencias:** `keywordConversionSuggester` con el texto, el tipo de elemento, los vecinos (por los conectores) y el nombre del marco. La razón se arma con las `matchedKeywords`: «Porque el paso habla de «mandar» y «recordatorio»».
- **Mientras el flujo carga** (`status === 'loading'`): esqueleto y «Preparando el proceso…», sin acciones.
- **Elegir un tipo convierte enseguida** (`convertElementToNode`): label = primera línea del texto (recortada a 120; si está vacía, el nombre del tipo), clave derivada, posición `placeForElement`; nodo y vínculo en **una** transacción con `surface: 'board'`. Aviso: «Le confirmo el horario» ahora es un paso automatizado, con «Ver en vista técnica» y «Deshacer» (deshace nodo y vínculo en un solo paso). La insignia pasa a «En construcción».
- **Conexiones sugeridas:** si `suggestEdgesFromConnectors` devuelve algo, el diálogo pasa a un segundo paso: «En el tablero, este paso está unido a «Reviso la agenda», que ya está automatizado. ¿Unimos también la automatización?», con una casilla por conexión (sin marcar) y «Unir las elegidas» (`connectPorts` con `surface: 'board'`) / «Ahora no». Se sugieren, no se crean solas (doc 05).
- **Usar pasos que ya existen:** lista de radio con los nodos sin vínculo del flujo (label y tipo) y «Vincular» (`bindElement`).
- **Navegación:**
  - «Ver en vista técnica» → `/p/:processId/flow?node=<primer nodo>`: la vista técnica encuadra **todos** los nodos del vínculo (`fitView({ nodes })`, 400 ms), selecciona el primero, abre el inspector y muestra `nf-attention`.
  - «Ver en el tablero» → `/p/:processId/board?element=<id>`: el tablero encuadra el elemento (`focusRequest` con `select: true`) y lo selecciona desde el callback del `setTimeout`, no en el cuerpo del efecto.
- **Borrar un elemento vinculado:** sus nodos no se borran. Aviso «Elemento eliminado. Su automatización quedó pendiente de revisión.» con «Deshacer»; el vínculo queda huérfano en Pendientes.
- **Borrar un nodo vinculado** (vista técnica): aviso «Nodo eliminado. «Le confirmo el horario» volvió a ser documentación en el tablero.» con «Deshacer».
- **Deshacer en la vista negocio:** `Ctrl+Z` y los botones de la barra pasan por el `UndoCoordinator`: deshacen lo último propio, sea un cambio del tablero o una conversión.

### 10.14 Pedido de automatización

- «Quiero que esto se haga solo» abre un `Popover` anclado al botón: título «Quiero que esto se haga solo», `TextArea` «Nota para quien lo automatice (opcional)» (hasta 500, con contador) y los botones «Pedir automatización» / «Cancelar». Se guarda con `boardStore.requestAutomation`; la insignia pasa a «A automatizar» y el aviso dice «Pedido enviado al equipo técnico» con «Deshacer».
- Con un pedido activo, el botón queda presionado y lo quita al instante (aviso y «Deshacer»).
- El pedido se resuelve al vincular el elemento: no se escribe nada en el tablero (`deriveStepStatus` le da prioridad al vínculo).

### 10.15 Textos clave

- **Razones de sintaxis** (`expressionSyntaxReasonLabels`): invalidCharacter «hay un carácter que no se reconoce» · unterminatedString «falta cerrar un texto entre comillas» · invalidEscape «hay una secuencia con \ que no existe» · invalidNumber «un número está mal escrito» · unexpectedToken «sobra o falta algo cerca de acá» · unexpectedEnd «la expresión termina antes de tiempo» · unclosedInterpolation «falta cerrar con }}» · emptyInterpolation «las llaves están vacías» · chainedComparison «no se pueden encadenar comparaciones: usá and» · callNotAllowed «solo se pueden llamar funciones de la lista» · trailingComma «sobra una coma al final».
- **Formatos** (`parameterFormatMessages`): email ««{field}» tiene que ser un email válido.» · uri ««{field}» tiene que ser una dirección web válida (https://…).» · date-time ««{field}» tiene que ser una fecha y hora válidas.» · date ««{field}» tiene que ser una fecha válida.» · time ««{field}» tiene que ser una hora válida (HH:mm).»
- `expressionSyntaxReasonLabels.unclosedInterpolation` contiene `}}`: `interpolate` solo reemplaza `{palabra}`, así que no lo toca. El test de `describeDiagnostic` lo verifica.

---

## 11. Plan de archivos

Leyenda: (N) nuevo · (M) modificado. Entre corchetes, la unidad dueña (§15). Ningún archivo tiene dos dueños en la misma ola.

```text
— Prerrequisitos (los crea el orquestador, §15.1) —
packages/{expressions,flow-document,flow-rules,node-sdk,nodes-core}/package.json, tsconfig.json, src/index.ts (stub)   (N)
packages/nodes-core/catalog/node-types.json (marcador)                                                               (N)
apps/web/package.json (dependencias nuevas) · package-lock.json (npm install)                                        (M)

— Ola 1 —
eslint.config.js · .prettierignore (+ packages/nodes-core/catalog/)                                           (M) [U1]
packages/contracts/src/{json,result,flow,diagnostics,parameter-schema,node-catalog,catalog-index}.ts           (N) [U1]
packages/contracts/src/board.ts · index.ts                                                                      (M) [U1]
packages/contracts/src/{json,flow,diagnostics,parameter-schema,node-catalog,catalog-index}.test.ts             (N) [U1]
packages/contracts/src/contracts.test.ts (casos de automationRequest)                                          (M) [U1]
packages/flow-document/src/{index,layout,read,write}.ts · {read,write,concurrency}.test.ts                      (N) [U1]
apps/web/src/i18n/es.ts · t.ts                                                                                  (M) [U1]
apps/web/src/i18n/es/{core,core-labels,flow-vocabulary}.ts                                                      (N) [U1]
apps/web/src/i18n/es/{ui,catalog,flow-editor,flow-panel,flow-inspector,board-conversion,workspace}.ts (vacíos)   (N) [U1]
apps/web/src/i18n/{describe-diagnostic.ts,describe-diagnostic.test.ts,messages.test.ts}                          (N) [U1]
apps/web/src/styles/index.css                                                                                   (M) [U1]
apps/web/src/styles/{flow-canvas,board-steps}.css (solo un comentario)                                          (N) [U1]
apps/web/src/test/fixtures/{catalog.ts,catalog.test.ts}                                                          (N) [U1]
docs/adr/0015-paquetes-de-reglas-y-documento-del-flujo.md · docs/adr/0016-dialecto-de-parametros-y-expresiones-etiquetadas.md (N) [U1]
docs/adr/README.md                                                                                              (M) [U1]
packages/expressions/src/{index,limits,span,values,issues,ast,lexer,template,parser,analyze,references,evaluate,
  rename,describe,completions}.ts · functions/{index,text,number,list,date}.ts                                   (N) [U2]
packages/expressions/src/*.test.ts (uno por módulo + security.test.ts + robustness.test.ts)                     (N) [U2]
docs/13-lenguaje-de-expresiones.md                                                                              (N) [U2]

— Ola 2 —
packages/flow-rules/src/{index,graph,ports,parameters,keys,instantiate,connection,scope,validate,severity,steps,
  summary,edge-suggestions,definition,test-fixtures}.ts · *.test.ts (+ validate.golden.test.ts, consistency.test.ts,
  validate.perf.test.ts)                                                                                        (N) [U3]
packages/node-sdk/src/{index,parameters,conditional,context,define-node,catalog,registry,contract,testing}.ts · *.test.ts (N) [U4]
packages/nodes-core/src/index.ts · triggers/{manual-trigger,webhook,schedule}.ts · logic/{condition,switch,merge,wait}.ts ·
  human/{human-task,approval}.ts · actions/{http-request,send-email}.ts · data/set-fields.ts · shared/compare.ts ·
  **/*.test.ts · contract.test.ts · catalog.test.ts                                                            (N) [U4]
packages/nodes-core/catalog/node-types.json (generado)                                                          (M) [U4]
apps/web/src/components/ui/{Dialog,Popover,Tabs,SegmentedControl,Field,TextInput,TextArea,Select,Checkbox,
  CheckboxGroup,RadioGroup,SearchableList,EmptyState,Kbd}.tsx · primitives.test.tsx                             (N) [U5]
apps/web/src/components/ui/toast.tsx (useAnnounce) · toast.test.tsx                                            (M/N) [U5]
apps/web/src/i18n/es/{ui,catalog}.ts                                                                            (M) [U5]
apps/web/src/app/use-theme.ts (store compartido) · use-theme.test.ts                                           (M/N) [U5]
apps/web/src/app/{navigation,use-route}.ts · navigation.test.ts                                                 (N) [U5]
apps/web/src/shared/{undo,undo-coordinator,use-media-query}.ts · undo-coordinator.test.ts                       (N) [U5]
apps/web/src/features/flow-document/{index,flow-store,flow-registry,flow-registry-context,persistence,
  use-flow-document,apply-fix,board-links,testing}.ts(x) · {flow-store,flow-store.concurrency,flow-registry,
  apply-fix,board-links}.test.ts                                                                                (N) [U5]
apps/web/src/features/node-catalog/{index,catalog-source,local-catalog-source,catalog-loader,catalog-context,
  node-visuals,catalog-search,conversion-suggester}.ts(x) · {local-catalog-source,catalog-loader,node-visuals,
  catalog-search,conversion-suggester,boundary}.test.ts(x)                                                      (N) [U5]
apps/web/src/test/fixtures/catalog-source.ts                                                                    (N) [U5]
apps/web/src/features/board/model/{board-store.ts,board-store.test.ts}                                          (M) [U5]

— Ola 3 —
apps/web/src/features/flow-editor/model/{flow-validation-service,board-context,placement,keyboard-navigation,
  canvas-commands,pending-items,steps-outline}.ts · *.test.ts (+ validation.budget.test.ts)                      (N) [U6]
apps/web/src/features/flow-editor/canvas/{FlowCanvas,FlowNodeCard,PortHandles,FlowEdge,NodeActionsToolbar,
  FlowCanvasToolbar,EmptyFlowHint,flow-canvas-ui-context}.tsx(ts) · flow-canvas-adapter.ts · *.test.ts(x)        (N) [U6]
apps/web/src/features/flow-editor/palette/{NodePalette,NodeTypeList,ConnectionsDialog,palette-model}.tsx(ts) · *.test.ts(x) (N) [U6]
apps/web/src/features/flow-editor/actions/FlowActions.tsx · FlowActions.test.tsx                               (N) [U6]
apps/web/src/features/flow-editor/panel/{DiagnosticsPanel,ProblemsList,PendingList,StepListView}.tsx · DiagnosticsPanel.test.tsx (N) [U6]
apps/web/src/i18n/es/{flow-editor,flow-panel}.ts · apps/web/src/styles/flow-canvas.css                         (M) [U6]
apps/web/src/features/flow-editor/inspector/{NodeInspector,NodeIdentity,KeyEditor,ParametersTab,DataTab,SettingsTab,
  BindingSection,SelectionSummary,ExpressionField,ReferenceChips,DataPicker,CompletionList}.tsx                 (N) [U7]
apps/web/src/features/flow-editor/inspector/fields/{FieldRenderer,StringField,NumberField,BooleanField,EnumField,
  CheckboxesField,DateTimeField,ListField,ObjectField,CredentialPlaceholder}.tsx                                (N) [U7]
apps/web/src/features/flow-editor/inspector/{schema-form-model,expression-editing,inspector-commands,
  data-picker-model,use-field-draft}.ts · *.test.ts · NodeInspector.test.tsx · ExpressionField.test.tsx          (N) [U7]
apps/web/src/i18n/es/flow-inspector.ts                                                                          (M) [U7]

— Ola 4 —
apps/web/src/features/board/canvas/{BoardCanvas,ElementToolbar,nodes,board-ui-context,BoardToolbar}.tsx(ts) · flow-adapter.ts (M) [U8]
apps/web/src/features/board/canvas/{StepStatusBadge,FrameCoverageChip,AutomationRequestPopover}.tsx              (N) [U8]
apps/web/src/features/board/conversion/{index,step-status-store,convert-element,ConvertElementDialog,
  use-board-conversion}.ts(x) · {step-status-store,convert-element}.test.ts · ConvertElementDialog.test.tsx       (N) [U8]
apps/web/src/features/board/canvas/BoardSteps.test.tsx                                                          (N) [U8]
apps/web/src/features/flow-editor/{TechnicalView.tsx,TechnicalView.test.tsx}                                    (N) [U8]
apps/web/src/features/home/{HomeScreen,TopBar}.tsx · HomeScreen.test.tsx                                         (M) [U8]
apps/web/src/features/home/{ViewSwitch,ProcessSelector,NoProcessesState}.tsx · process-list.ts · process-list.test.ts (N) [U8]
apps/web/src/features/home/WorkspaceViews.test.tsx                                                              (N) [U8]
apps/web/src/i18n/es/{board-conversion,workspace}.ts · apps/web/src/styles/board-steps.css                     (M) [U8]
apps/web/src/shared/palette.ts (PROCESS_HUES)                                                                   (M) [U8]
docs/{02-glosario,03-arquitectura,04-modelo-de-dominio,05-tablero-y-vistas,06-sistema-de-nodos,09-convenciones-de-codigo,
  10-roadmap,11-diseno-ui-ux}.md · README.md                                                                    (M) [U8]
```

---

## 12. Plan de tests

Todo con Vitest. Lógica pura en `node`; interfaz con `// @vitest-environment jsdom` + `import '<…>/test/dom-setup'`. No se usa Playwright. En jsdom xyflow no mide los nodos (el `ResizeObserver` es un stub): las conexiones se verifican **en el store**, no en el DOM, y los tests usan las alternativas sin arrastre.

| Unidad | Qué se testea |
|---|---|
| U1 · contracts | Un `FlowNode` válido; clave vacía o mal formada aceptada por el schema (el borrador puede ser inválido); `isExpressionValue` (sí con `{ $expr }`; no con `{ $expr, x }`, un string o una lista); `getJsonAtPath`/`setJsonAtPath` (inmutable, borrar, crear intermedios); el dialecto acepta las salidas reales de `z.toJSONSchema` (email, url, int, enum con default, opcional, lista de objetos, `{}`) y rechaza `anyOf`, `$ref`, `const` y claves desconocidas; `catalogNodeTypeSchema` con los dos tipos de puertos; `createCatalogIndex` (`latest`, `listLatest`, `byCategory` con categorías vacías); `automationRequest` en una nota. |
| U1 · flow-document | Ida y vuelta `writeNode` → `readFlowDocument`; entradas inválidas y claves distintas del id se ignoran y se cuentan; un parámetro que no es JSON se descarta solo; `isNewerSchema`; orden por id. **Concurrencia** (dos `Y.Doc` con `encodeStateAsUpdate`/`applyUpdate`): mover y editar un parámetro del mismo nodo se combinan; dos parámetros distintos se combinan; dos `writeBinding` del mismo elemento dejan uno; una conexión hacia un nodo borrado queda en la `definition`. |
| U1 · i18n | `messages.test.ts`: sin claves repetidas entre módulos. `describe-diagnostic.test.ts`: recorre `FLOW_DIAGNOSTIC_CODES` con parámetros de muestra; el texto no está vacío y no le queda ningún `{param}`; formato por `format`; «¿Quisiste decir…?» con `suggestion`; `field` faltante usa «Este campo». El fixture de catálogo parsea con `nodeCatalogSchema`. |
| U2 · expressions | **Parser:** tabla de unas 60 filas fuente → forma impresa (precedencia, asociatividad, `a == b == c`, `a.b()`, `[1,]`, `(`, comillas, `\{{`, `}}` dentro de un texto, plantilla sin cerrar, profundidad 33, 101 interpolaciones, `isSingleExpression` con espacios); spans exactos. **Operadores de otros lenguajes:** `&&` da el issue y se parsea como `and`. **Evaluador:** tabla de unas 80 filas con cada regla de §5.2 (tipo conservado, concatenación, `null`, índices, igualdad profunda, cortocircuito, `??`, ternario, errores con su tramo, división por cero, límites). **Funciones:** las 27, con `formatDate("2026-11-26T12:00:00Z", "EEEE d 'de' MMMM, HH:mm", "America/Argentina/Buenos_Aires")` → «jueves 26 de noviembre, 09:00» y `addDays("2026-03-28T10:00:00Z", 1, "Europe/Madrid")` → `"2026-03-29T09:00:00.000Z"` (cambio de horario). **Análisis:** un caso por código. **Seguridad:** `constructor`, `__proto__`, `prototype` y `toString` dan `null`; un objeto con *getter* en las raíces no lo ejecuta; sin acceso a globales. **Robustez:** 2 000 plantillas pseudoaleatorias con un generador congruencial propio y semilla fija: `parseTemplate` nunca lanza y `evaluateTemplate` siempre termina. **Renombre:** con punto, con corchetes, varias apariciones, `recibir` no toca `recibir_turno`, textos entre comillas intactos, interpolaciones rotas salteadas y contadas. **Autocompletado:** cada contexto, y null fuera de llaves. **Chips:** referencia, expresión, inválida. |
| U3 · flow-rules | **Grafo:** ciclo simple y en ocho, lazos ignorados, Kahn determinista, `wouldCreateCycle`, ancestros con distancia, `alwaysRunsBefore` en un rombo (`T→C→(A\|B)→R`: C domina a R, A no) y con ciclos (siempre true). **Puertos:** estáticos, dinámicos con `fallbackLabel`, ítems sin id o repetidos, label expresión, `error` según política, `removedOutputPorts`. **Parámetros:** un caso por código `FLOW_PARAMETER_*`; `showWhen` con hermano en expresión; `''` requerido da REQUIRED; `default` satisface; `format` gana a `pattern`. `defaultParameters` con `minItems` y `autoId`. **Claves:** tabla de `deriveNodeKey`, `nearestKey`, `planNodeKeyRename` sobre varios nodos y parámetros anidados (`affectedNodes`, `skippedInterpolations`). **Golden:** unos 25 flujos de ejemplo, uno por regla, con código, objetivo, severidad y fix esperados, y uno combinado. **Determinismo:** 20 permutaciones del mismo flujo dan el mismo resultado. **Incremental:** cambiar un nodo solo vuelve a analizar ese nodo (espía sobre el análisis). **Rendimiento:** 500 nodos en cadena con 2 expresiones cada uno, validación completa en menos de 1 000 ms. **Consistencia:** `EXPRESSION_SYNTAX_REASONS` = `SYNTAX_REASONS`; `MAX_EXPRESSION_TEMPLATE_LENGTH` = `maxTemplateLength`. **Resto:** `checkConnection` (cada rechazo), `instantiateNode`, `buildExpressionScope`, `shapeFields`, `deriveStepStatus` (los 6 estados), `renderBusinessSummary`, `suggestEdgesFromConnectors`, `validateFlowForPublish` (solo bloquean los errores; credenciales en `publish`). |
| U4 · node-sdk | `expr` y `field` producen `x-expression`, `x-ui`, `title` y `default` en el JSON Schema; `defineNode` aplica `requiredWhenShown` con `superRefine` sin cambiar el JSON Schema; `buildCatalog` detecta `type`+`version` repetidos y un puerto `error` declarado; `stableHash` no cambia con el orden de las claves; `checkNodeContract` con un nodo roto por cada regla; `createTestContext` y los dobles (un servicio no configurado lanza un error claro); `undeclaredPorts`. |
| U4 · nodes-core | Un test por nodo con `createTestContext`: la Condición elige `true`/`false` con cada operador; el Switch, su caso o `fallback`; Esperar devuelve `wait` con la fecha calculada (y `success` si ya pasó); Tarea humana y Aprobación devuelven `wait` y, con `resume`, su puerto; HTTP con 503 da `fail` reintentable, con 404 no reintentable, con red caída `HTTP_NETWORK`; email rechazado da `EMAIL_REJECTED` con `businessMessage`; Definir campos arma el objeto; los disparadores con `activate` y `receive`. En todos, `undeclaredPorts` vacío. **Contrato** y **catálogo** (§8.3). |
| U5 · primitivas y compartidos | `Dialog` atrapa el foco, cierra con `Esc` y devuelve el foco; `Popover` con clic afuera; `Tabs` con flechas, `Home` y `End`; `SegmentedControl` con flechas y `aria-checked`; `SearchableList` con flechas, `Enter`, `aria-activedescendant` y grupos; `useAnnounce` escribe en la región de los avisos; `useTheme` compartido (dos componentes ven el mismo tema); `parseRoute`/`formatRoute` en tabla (ida y vuelta, ids inválidos); `UndoCoordinator` (orden entre dos targets, saltea los vacíos, una acción nueva vacía rehacer, la historia propia de un target no emite `added`). |
| U5 · documento y catálogo | **FlowStore:** invariantes (lazo, repetida, `KEY_TAKEN`, límites); `removeNodes` limpia conexiones y vínculos; `convertElement` atómico (un `undo('board')` quita nodo y vínculo); las dos historias son independientes; `stopCapturing` (dos ediciones del mismo campo son un paso, dos acciones estructurales son dos); el snapshot reutiliza los nodos que no cambiaron (`toBe`); lo inválido escrito desde afuera se ignora; versión futura deja `readOnly`; `applyNodeKeyRename` es un paso. **Concurrencia** (`flow-store.concurrency.test.ts`, dos stores con docs sincronizados): los 10 casos de §13 que tocan el documento; lo remoto no entra en ninguna historia. **Registro:** conteo de referencias, liberación diferida y estados `loading`/`ready`/`unavailable` con temporizadores falsos; `get` no tiene efectos. **`applyDiagnosticFix`:** cada tipo. **Catálogo:** la fuente local parsea el JSON (marcador o real); JSON inválido → `CATALOG_INVALID`; import que falla → `CATALOG_UNAVAILABLE`; el loader pasa por `loading`, `ready` y `error` y reintenta; `categoryVisuals` cubre todas las categorías; ícono desconocido → el de la categoría. **Búsqueda** (fixture): normalización, palabras vacías, raíz común, frase, desempate; «mandar recordatorio» sugiere Enviar email primero; un rombo «¿Hay lugar?» sugiere Condición primero. **Límites:** `boundary.test.ts`. **BoardStore:** pedir y quitar un pedido, solo dentro de un marco, se conserva al mover y al editar el texto, se borra con el elemento, deshacer lo cubre, `undoTarget`. |
| U6 · lienzo | **Modelo:** `FlowValidationService` (debounce con un `schedule` falso, `getNodeSummary` estable, `refresh`); `neighborInDirection` en tabla; `placeAfter` sin superposición; `addNodeOfType` desde un puerto crea y conecta y rechaza un ciclo; `computePendingItems` con los tres tipos; `steps-outline` en orden topológico; presupuesto: 500 nodos y 1 000 conexiones, revalidar después de cambiar un nodo en menos de 300 ms. **Adaptador:** conserva la identidad de los nodos sin cambios; omite las conexiones a nodos inexistentes; puerto fantasma para una conexión a un puerto inexistente; handles por puerto. **jsdom:** muestra los nodos con label, tipo, nombre accesible y puertos con nombre; `Ctrl+K` → escribir «email» → `Enter` → el nodo está en el store y se pide el inspector; «+» en «Sí» → paleta sin disparadores → nodo nuevo y conexión en el store; «Conexiones…» conecta sin arrastrar, muestra los destinos inválidos con su motivo y quita; `Supr` elimina con aviso y «Deshacer» lo restaura; `Ctrl+Z` / `Ctrl+Y`; las flechas mueven la selección al vecino; `Shift+→` mueve 16 px; estado vacío y sus acciones; solo lectura; el panel agrupa problemas, «Ir» llama a `onGoToNode` con el `parameterPath`, cada arreglo llama a `onApplyFix`; la lista de pasos es una tabla en orden topológico. |
| U7 · inspector | **Modelos puros:** `schema-form-model` con todos los widgets; `expression-editing` (Fijo ↔ Expresión en tabla, insertar en el cursor); `data-picker-model`; `inspector-commands` (`updateParameter` poda la salida de un caso quitado, `updatePolicy` poda `error`). **jsdom:** `sendEmail` genera «Para», «Asunto» y «Mensaje» con etiqueta visible; un requerido vacío muestra el error al salir, con `aria-invalid`; Fijo → Expresión y vuelta (aviso «Deshacer»); escribir `{{ nodes.` ofrece solo ancestros; el selector de datos inserta en el cursor; los chips dicen «Email · de «Recibir turno»»; renombrar la clave muestra la vista previa, actualiza la expresión de otro nodo y avisa; clave inválida o tomada → error junto al campo; agregar y quitar un caso del Switch cambia los puertos del store; quitar un caso conectado avisa y «Deshacer» restaura la conexión; Configuración: `continue` agrega el puerto `error`, «Desactivar» funciona, X/Y mueven el nodo; un campo con foco adopta un cambio remoto si no tiene cambios propios. |
| U8 · tablero e integración | **`StepStatusStore`:** retiene y libera los flujos al aparecer y desaparecer marcos; estados de los tres tipos; nada mientras carga; cobertura por marco. **`convert-element`:** label de la primera línea, clave derivada, posición, un paso de deshacer. **Tablero (jsdom):** «Quiero que esto se haga solo» → insignia «A automatizar» con ícono y texto, y el nombre accesible lo incluye; fuera de un marco, `aria-disabled` y el aviso; «Convertir» → diálogo con sugerencias y razón → elegir → «En construcción»; `Ctrl+Z` en el tablero deshace la conversión; las conexiones sugeridas se ofrecen sin marcar; «Usar pasos que ya existen» vincula. **`process-list`:** orden, último proceso, proceso inexistente. **`HomeScreen`:** los 4 tests actuales siguen pasando; el cambio de vista cambia la URL y «atrás» vuelve; sin marcos, el estado vacío; menos de 768 px deshabilita «Técnica» (stub de `matchMedia`). **Recorrido completo** (`WorkspaceViews.test.tsx`, catálogo real): (1) el asistente en modo básico agrega el proceso de turnos; (2) se selecciona «Le confirmo el horario» y se convierte con «Enviar email»; (3) la insignia dice «En construcción»; (4) «Ver en vista técnica» lleva a `/p/<id>/flow?node=` con el nodo seleccionado, el inspector abierto y el problema «Falta un disparador activo…»; (5) desde la paleta se agrega «Disparador manual» y se conecta con «Conexiones…»; (6) el problema del disparador desaparece; (7) «Ver en el tablero» vuelve al tablero con el elemento seleccionado; (8) `history.back()` vuelve a la vista técnica. Al final, `npm run check` completo. |

---

## 13. Riesgos y cómo se mitigan

| Riesgo | Mitigación | Test |
|---|---|---|
| Ediciones concurrentes del mismo nodo que se pisan | `Y.Map` por nodo y por parámetro (D6). Las listas (casos) son atómicas: límite documentado | U1, U5 concurrencia (1) mover + editar, (2) dos parámetros |
| Doble conversión concurrente del mismo elemento | Vínculos con el `elementId` como clave: queda uno; el otro nodo queda sin vincular y se ve | U1 y U5 (3) |
| Conexión hacia un nodo borrado en paralelo | Queda en el documento, `FLOW_EDGE_UNKNOWN_NODE` con «Quitar conexión»; si se deshace el borrado, vuelve a dibujarse | U5 (4) |
| Puerto dinámico que desaparece | Poda en la misma transacción al editar; si la conexión llega después por concurrencia, puerto fantasma + `FLOW_EDGE_UNKNOWN_PORT` + «Quitar conexión» | U5 (5), U6, U7 |
| Renombrar una clave mientras otro escribe la vieja | Renombre por AST en una transacción; queda `FLOW_EXPRESSION_UNKNOWN_NODE` con la sugerencia más cercana (Levenshtein ≤ 2) y «Cambiar a «x»»; un campo con foco sin cambios propios adopta el valor remoto | U2, U3, U5 (6), U7 |
| Dos claves iguales | No se corrigen solas (romperían expresiones): `FLOW_NODE_KEY_DUPLICATE` + `FLOW_EXPRESSION_AMBIGUOUS_NODE` + «Editar clave» | U5 (7), U3 |
| Conexión creada dos veces | `FLOW_EDGE_DUPLICATE` (advertencia) con «Quitar conexión» | U5 (8) |
| Un nodo en dos vínculos | `FLOW_BINDING_NODE_DUPLICATE` con «Desvincular» | U5 (9) |
| Lo remoto en la historia de deshacer | Los `UndoManager` siguen solo los orígenes propios | U5 (10) |
| Vínculos huérfanos (elemento borrado, movido de marco, marco borrado) | Nunca se borra lógica: advertencia + Pendientes con «Desvincular»; el flujo de un marco borrado se conserva y vuelve con deshacer | U3, U6, U8 |
| Ciclos | `checkConnection` los impide en la UI; si llegan por fusión, `FLOW_CYCLE` marca cada conexión; con ciclos no se calculan dominadores (sin falsos «puede faltar») | U3, U6 |
| Datos corruptos o de una versión futura | Zod solo de forma al leer; lo descartado se cuenta y se muestra (`FLOW_DOCUMENT_ENTRIES_IGNORED`); versión futura → solo lectura | U1, U5 |
| Expresiones peligrosas o que no terminan | Sin `eval`/`Function` (ESLint en todo el monorepo); solo propiedades propias, sin *getters*; sin llamadas a miembros; límites de largo, profundidad, pasos, texto y resultado | U2 seguridad y robustez |
| `pattern` del catálogo (ReDoS) | Hoy el catálogo es nuestro y `pattern` está acotado a 2 000 caracteres. Antes de aceptar nodos de terceros, el validador deja de ejecutar `pattern` ajenos (ADR-0016) | U1, U4 |
| `$expr` reservado | Un objeto fijo con solo `$expr` se leería como expresión: `validateParameters` lo detecta en campos sin `x-expression` y el formulario nunca genera esa forma en modo Fijo | U3, U7 |
| El front importa código de nodos | ESLint (`no-restricted-imports`) más el test de límites, que también cubre `import()` dinámicos | U5 |
| Catálogo desactualizado | `toMatchFileSnapshot` hace fallar CI; `catalog:update` lo regenera; el front valida el JSON con Zod; cada nodo guarda su `typeVersion` (`FLOW_NODE_TYPE_VERSION_UNKNOWN` u `OUTDATED`) | U4, U5 |
| Rendimiento de la validación | Validador incremental con caché por nodo y LRU de parseos; *debounce* de 120 ms; objetivo de 500 nodos en menos de 1 s la primera vez y menos de 300 ms al cambiar uno (márgenes amplios para CI) | U3, U6 |
| Rendimiento del lienzo | Identidad estable de nodos sin cambios (store + adaptador); cada tarjeta se suscribe a su resumen; selección aplicada en el render sin recrear nodos; `onlyRenderVisibleElements` con más de 100; detalle reducido con zoom bajo | U5, U6 |
| El tablero abre el flujo de cada marco | Registro con conteo de referencias y liberación a los 30 s; razonable hasta unas decenas de procesos (ADR-0014 acota el tamaño). Con servidor, el estado por paso llega agregado por la API (doc 05) | U5, U8 |
| Dos pestañas del mismo navegador | `y-indexeddb` no sincroniza en vivo entre pestañas; los cambios se fusionan sin pérdida al recargar. Se resuelve con el servidor de colaboración (ADR-0006) | Documentado en docs/05 |
| Deshacer entre vistas | El coordinador saltea los targets que ya no pueden deshacer; los avisos llaman al `undo` de su propia historia; tests de orden con dos targets | U5, U8 |
| Unidades en paralelo en el mismo árbol | Archivos disjuntos por ola (§11); los compartidos (`es.ts`, `index.css`, `eslint.config.js`) son de U1; cada feature tiene su archivo de mensajes y su CSS | — |
| xyflow en jsdom | Los tests no dependen de arrastrar ni de medidas: usan las alternativas sin arrastre y verifican el store. `NodeToolbar` sí se dibuja con `isVisible` | U6, U8 |
| El tablero guarda solo los arrastres | Hoy mover un elemento con flechas (comportamiento de xyflow) no se persiste. Es un problema anterior a esta iteración: se anota y se corrige junto con D10 | — |

---

## 14. Fuera de esta iteración

| Queda afuera | Lugar preparado |
|---|---|
| Backend, API y servidor de colaboración | `NodeCatalogSource`, `FlowPersistenceFactory`, `flow-document` y `flow-rules` compartibles; `validateFlowForPublish` |
| Publicar versiones y activar | Botón «Publicar» con el contador, `aria-disabled` y aviso; modo `publish` de `validateFlow` |
| Motor de ejecución y ejecuciones de prueba | Botón «Probar», pestaña Datos con estado vacío, `evaluateTemplate`, `resume`, `readiness`, `NodeRegistry` |
| Credenciales reales | Selector deshabilitado, `FLOW_CREDENTIAL_PENDING`, `CredentialLookup` |
| Integraciones externas | El contrato de `node-sdk` y `KNOWN_NODE_ICONS` con ícono de respaldo |
| Formulario, Para cada, Llamar a proceso | `container`, `parentId`, raíz `loop`, categoría `subprocess` |
| Sugerencias con IA | Puerto `ConversionSuggester` |
| Ordenar automáticamente el flujo | — (se arma a mano o con `placeAfter`) |
| Duplicar nodos, copiar y pegar | — |
| Recuperar el flujo de un marco borrado desde el selector | El flujo queda guardado; deshacer el borrado del marco lo recupera |
| Alinear el teclado del tablero con doc 11 y persistir sus movimientos con flechas | D10 |
| Variables (`vars`) | La raíz existe; `FLOW_EXPRESSION_UNKNOWN_VARIABLE` se activa cuando haya variables |
| Migraciones de documento (`meta.schemaVersion > 1`) | Solo lectura ante una versión más nueva |

---

## 15. Unidades de trabajo

### 15.1 Prerrequisitos (los hace el orquestador antes de la ola 1)

1. Crear los cinco `package.json`.

`packages/expressions/package.json`:

```json
{
  "name": "@nodeinfinite/expressions",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": { ".": "./src/index.ts" },
  "scripts": { "typecheck": "tsc -p tsconfig.json", "test": "vitest run --passWithNoTests" }
}
```

`packages/flow-document/package.json`:

```json
{
  "name": "@nodeinfinite/flow-document",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": { ".": "./src/index.ts" },
  "scripts": { "typecheck": "tsc -p tsconfig.json", "test": "vitest run --passWithNoTests" },
  "dependencies": { "@nodeinfinite/contracts": "*", "yjs": "13.6.33" }
}
```

`packages/flow-rules/package.json`:

```json
{
  "name": "@nodeinfinite/flow-rules",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": { ".": "./src/index.ts" },
  "scripts": { "typecheck": "tsc -p tsconfig.json", "test": "vitest run --passWithNoTests" },
  "dependencies": { "@nodeinfinite/contracts": "*", "@nodeinfinite/expressions": "*" }
}
```

`packages/node-sdk/package.json`:

```json
{
  "name": "@nodeinfinite/node-sdk",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": { ".": "./src/index.ts", "./testing": "./src/testing.ts" },
  "scripts": { "typecheck": "tsc -p tsconfig.json", "test": "vitest run --passWithNoTests" },
  "dependencies": { "@nodeinfinite/contracts": "*", "zod": "4.6.7" }
}
```

`packages/nodes-core/package.json`:

```json
{
  "name": "@nodeinfinite/nodes-core",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": { ".": "./src/index.ts", "./catalog.json": "./catalog/node-types.json" },
  "scripts": {
    "typecheck": "tsc -p tsconfig.json",
    "test": "vitest run --passWithNoTests",
    "catalog:update": "vitest run src/catalog.test.ts -u"
  },
  "dependencies": { "@nodeinfinite/contracts": "*", "@nodeinfinite/node-sdk": "*" },
  "devDependencies": { "@nodeinfinite/expressions": "*" }
}
```

2. En cada uno de los cinco paquetes, `tsconfig.json` igual al de `contracts` y `src/index.ts` con `export {};`:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "types": [] },
  "include": ["src"]
}
```

3. `packages/nodes-core/catalog/node-types.json` con el marcador `{"formatVersion":1,"hash":"0000000000000000","nodeTypes":[]}` y un salto de línea final.
4. En `apps/web/package.json`, sumar a `dependencies`: `"@nodeinfinite/expressions": "*"`, `"@nodeinfinite/flow-document": "*"`, `"@nodeinfinite/flow-rules": "*"`, `"@nodeinfinite/nodes-core": "*"`.
5. `npm install` en la raíz (actualiza `package-lock.json` y enlaza los workspaces). Verificar con `npm run check`, que tiene que pasar igual que antes.

### 15.2 Reglas comunes

1. **Implementar el contrato tal como está acá.** Si hace falta cambiar una firma de §3 a §9, la unidad lo reporta y no la cambia por su cuenta.
2. **Tocar solo los archivos asignados** (§11). En una ola, los conjuntos son disjuntos.
3. **Sin dependencias nuevas**, sin `npm install`, sin tocar `package.json` raíz, `package-lock.json` ni los `package.json` de los paquetes.
4. **Verificar con los comandos de la unidad:** en paquetes, `npm run typecheck -w <paquete>` y `npm test -w <paquete>`; en web, `npx vitest run <sus archivos>` desde `apps/web`, `npx tsc -p apps/web/tsconfig.json` (sin errores **en sus archivos**: los de otra unidad de la misma ola pueden estar a medio hacer) y `npx eslint <sus archivos>`. El `npm run check` completo lo corre el orquestador al cerrar cada ola, y U8 al final.
5. **Pantallas** (U5, U6, U7, U8): checklist de doc 11 y las restricciones técnicas: xyflow 13 con `changes.applyTo`, `forceColorMode` y `ariaLabelConfig`; react-hooks 7 (sin setState sincrónico en efectos ni escritura de refs en el render: suscripción con setState en el callback y estado inicial perezoso); Tailwind v4 con `translate` y `scale` listados en `transition-[…]`; textos por i18n; sin `any` ni `!` fuera de tests.
6. **Sin `git commit` ni `git push`.**

### 15.3 Olas

```mermaid
flowchart LR
  P[Prerrequisitos] --> U1 & U2
  U1 & U2 --> U3 & U4 & U5
  U3 & U5 --> U6 & U7
  U4 & U6 & U7 --> U8
```

| Ola | Unidades (en paralelo) | Cierra cuando |
|---|---|---|
| 1 | U1 Contratos, documento y fundaciones · U2 Lenguaje de expresiones | `npm run check` en verde |
| 2 | U3 Reglas del flujo · U4 SDK y nodos básicos · U5 Base del front | `npm run check` en verde |
| 3 | U6 Lienzo técnico, paleta y panel inferior · U7 Inspector | `npm run check` en verde |
| 4 | U8 Tablero, conversión e integración | `npm run check` en verde y recorrido completo |

Ocho unidades en vez de siete: juntar dos de ellas obligaría a que una unidad consuma código de otra de su misma ola o a una unidad demasiado grande para revisar. El detalle de cada unidad (instrucciones, firmas que expone y consume, archivos y criterios de aceptación) acompaña a esta especificación en el plan de implementación.

---

## 16. Al terminar

1. Avisarle al responsable del producto que el trabajo está listo para commitear. El commit y el push los pide él.
2. ADR-0015 y ADR-0016 quedan en **Propuesta**: los acepta o rechaza él.
3. Confirmar las decisiones D1 a D17, en especial D2 (catálogo como dato importado), D7 (deshacer entre vistas) y D10 (teclado del tablero).
4. Recordar que esta iteración refuerza la opción B de ADR-0006 (Yjs), sin cerrarla.
5. No hay SQL ni migraciones de base en esta iteración.
