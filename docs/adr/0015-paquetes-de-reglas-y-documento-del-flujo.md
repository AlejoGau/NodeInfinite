# ADR-0015: Reglas y documento del flujo en paquetes puros, y el catálogo como dato

- **Estado:** Propuesta
- **Fecha:** 2026-11-26

## Contexto

La vista técnica ([docs/12](../12-vista-tecnica.md)) edita un flujo por proceso en el navegador: un documento Yjs (`process:<processId>:flow`) con nodos, conexiones y vínculos. Mientras se edita, el editor muestra diagnósticos en vivo: claves repetidas, conexiones a puertos que no existen, parámetros inválidos, expresiones que usan datos de nodos que corren después. Más adelante, el caso de uso `PublishFlow` del backend va a validar el mismo borrador antes de crear una versión publicada y, si falla, va a responder un 422 con los problemas.

Hay cuatro fuerzas en juego:

- **Una sola validación.** Si el front y el back validan con código distinto, el 422 de publicar puede no coincidir con lo que el editor mostró como válido. Es el peor error posible para quien publica: "el editor me dijo que estaba bien".
- **Una sola lectura del documento.** El `collab-draft-reader` del backend tiene que leer el documento Yjs igual que el front: mismo layout, mismas reglas para descartar lo que está dañado. Si no, el backend publica algo distinto de lo que se ve.
- **El catálogo sin código de servidor.** El editor necesita los tipos de nodo (parámetros, puertos, credenciales) para dibujar formularios y validar. [docs/03](../03-arquitectura.md) dice que "el front no importa `nodes-core`": el catálogo se sirve por API. Hoy no hay API, y el catálogo tiene que llegar igual, sin arrastrar `execute` ni SDKs de terceros al bundle.
- **Las reglas de dependencia.** [docs/09](../09-convenciones-de-codigo.md) dice que `domain/` no importa nada salvo `shared/` y `packages/contracts`. Si las reglas del flujo viven en un paquete, el dominio del módulo `flow` tiene que poder usarlo.

## Opciones consideradas

### A. Validar y leer el documento dentro de `apps/web`

- **A favor:** no hay paquetes nuevos; es lo más rápido para esta iteración.
- **En contra:** el backend tendría que reescribir la validación y la lectura. Dos implementaciones de las mismas reglas divergen con el tiempo, y el 422 de publicar dejaría de coincidir con los diagnósticos del editor.

### B. Un paquete con las reglas y la lectura del documento juntas

- **A favor:** un solo paquete nuevo.
- **En contra:** las reglas quedan atadas a Yjs. Quien solo valida una `FlowDefinition` (un worker que la lee de la base, un test) arrastra Yjs sin necesitarlo, y el dominio del backend no podría importarlo sin importar un detalle de infraestructura.

### C. Dos paquetes puros: `flow-rules` y `flow-document`

`@nodeinfinite/flow-rules` tiene las reglas sobre `FlowDefinition` y el catálogo. `@nodeinfinite/flow-document` tiene el layout del documento Yjs y su codec de lectura y escritura validado con Zod.

- **A favor:** el front y el back usan exactamente las mismas reglas y la misma lectura; las reglas no dependen de Yjs; cada paquete tiene un alcance que se puede revisar.
- **En contra:** dos paquetes más para mantener, con sus límites vigilados por ESLint.

### Para el catálogo: archivo en `public/` o JSON importado

- **`fetch` de un archivo en `public/`:** cumple docs/03 a la letra, pero obliga a que un paquete escriba en la carpeta de la app y rompe el test de `HomeScreen`, que reemplaza `fetch`.
- **`import()` dinámico de un JSON generado:** `nodes-core` genera `catalog/node-types.json` y el front importa solo ese archivo, detrás del puerto `NodeCatalogSource`. No hay código de servidor en el bundle, la forma es la de `GET /catalog/node-types` y los tests inyectan una fuente de prueba.

## Decisión

**C: dos paquetes puros**, y **el catálogo como JSON importado** detrás de `NodeCatalogSource`.

### `@nodeinfinite/flow-rules`

Depende solo de `contracts` y `expressions`. No usa React, Yjs, el DOM ni `eval`. Su alcance queda fijo:

- **Incluye:** grafo y ancestros, puertos (estáticos, dinámicos y el puerto `error`), validación de parámetros contra el dialecto ([ADR-0016](0016-dialecto-de-parametros-y-expresiones-etiquetadas.md)), claves de nodo y el plan de renombre, instanciación de nodos, reglas de conexión, alcance de las expresiones, `validateFlow` (modos `draft` y `publish`) y `validateFlowForPublish`, estado de los pasos, resumen en lenguaje de negocio y sugerencia de conexiones.
- **No incluye:** la búsqueda en el catálogo y el sugeridor de conversión por palabras clave, que son parte de la interfaz y viven en el front; ni la resolución de expresiones en ejecución, que es del futuro paquete `engine`.

### `@nodeinfinite/flow-document`

Depende solo de `contracts` y `yjs`. No usa React, el DOM ni `y-indexeddb`: la persistencia es de quien abre el documento. Reglas del codec:

- La lectura nunca lanza y nunca escribe. Lo que no cumple la forma se descarta y se cuenta, igual en todos los clientes.
- Un nodo es un `Y.Map` y sus parámetros otro `Y.Map`, así mover un nodo y editar un parámetro a la vez no se pisan.
- Los vínculos usan el `elementId` como clave: un elemento tiene a lo sumo un vínculo aunque dos personas lo conviertan a la vez.
- Las conexiones hacia nodos que no existen se conservan; `validateFlow` las informa.

### `createCatalogIndex` en `contracts`

El índice del catálogo (buscar un tipo por versión, la última versión de cada tipo, agrupar por categoría) vive junto al schema del catálogo, como `isFrame` vive junto al del tablero. No tiene reglas: así el front puede cargar el catálogo sin esperar a `flow-rules`.

### El catálogo como dato

- `nodes-core` genera `catalog/node-types.json` con un test de snapshot de archivo (`toMatchFileSnapshot`); un JSON desactualizado hace fallar CI y `npm run catalog:update -w @nodeinfinite/nodes-core` lo regenera.
- El front importa **solo** `@nodeinfinite/nodes-core/catalog.json`, con `import()` dinámico, en un único archivo (`local-catalog-source.ts`). Lo valida con `nodeCatalogSchema` antes de usarlo.
- ESLint (`no-restricted-imports`) prohíbe en `apps/web` cualquier otro import de `nodes-core` y todo import de `node-sdk`. Como esa regla no ve los `import()` dinámicos, un test de límites recorre el código del front y falla si encuentra uno.
- Con servidor, `createHttpNodeCatalogSource(baseUrl)` reemplaza a la fuente local sin tocar la interfaz.

Si se prefiere la letra de docs/03, la alternativa queda escrita: un paso de build copia el JSON como asset y solo cambia `localNodeCatalogSource`.

### Enmiendas a la documentación

- **docs/03**, sección "Qué no comparten": "el front no importa `nodes-core`" pasa a "el front no importa **código** de `nodes-core`: usa solo su catálogo generado, como dato".
- **docs/09**, reglas de dependencia: `domain/` puede importar, además de `shared/` y `packages/contracts`, los paquetes puros sin entrada ni salida: `expressions` y `flow-rules`. `flow-document` depende de Yjs, así que lo usa `infrastructure/` (el `collab-draft-reader`), no `domain/`.

### Reglas en todo el monorepo

`no-eval`, `no-new-func` y `no-implied-eval` pasan a ser errores de ESLint en todos los paquetes ([ADR-0012](0012-expresiones-seguras-y-sandbox.md)). En `flow-rules`, `flow-document` y `expressions`, ESLint prohíbe además los globales del navegador (`window`, `document`, `fetch`…) y los imports de React, xyflow, `y-indexeddb` y `node:*`, y de Yjs salvo en `flow-document`. `expressions` tampoco puede importar Zod ni otros paquetes internos.

## Consecuencias

**Positivas**
- El 422 de publicar va a traer los mismos diagnósticos que mostró el editor, con los mismos códigos y arreglos.
- El backend lee el documento del flujo exactamente igual que el front.
- El bundle del front no arrastra código de nodos ni SDKs de terceros.
- Cada paquete se testea solo, sin navegador ni base.

**Negativas o costos**
- Dos paquetes más, con límites que hay que mantener en ESLint y en el test de límites.
- El catálogo generado hay que regenerarlo cuando cambia un nodo; si se olvida, CI falla.
- El front depende en el build del paquete `nodes-core`, aunque solo de su JSON.
- docs/03 y docs/09 cambian, y hay que actualizarlas cuando se acepte este ADR.

**Qué haría revisar esta decisión**
- Que una regla del flujo necesite datos que solo tiene el backend (credenciales, procesos de la organización). Entra por un puerto, como `CredentialLookup`, no por un import; si eso no alcanza, se revisa el alcance de `flow-rules`.
- Que el catálogo pase a depender de la organización (integraciones instaladas por cliente): entonces la fuente HTTP reemplaza al JSON importado, que ya está preparado detrás de `NodeCatalogSource`.
- Que `flow-rules` pese demasiado en el bundle del front.
