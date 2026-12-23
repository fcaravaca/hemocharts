# hemogram

Librería de gráficas escrita en Blood: un núcleo puro que convierte datos en un
frame de primitivas de dibujo, renderers enchufables (SVG, UI nativa/web) y un
playground interactivo compilado a WebAssembly.

## Estructura

| Ruta | Paquete | Contenido |
| --- | --- | --- |
| `packages/core` | `hemogram` | Modelo (`Chart`, `Series`, `Axis`, `Annotation`), ticks, escalas y layout a `Frame`/`Prim`. Sin dependencias y sin render. |
| `packages/svg` | `hemogram.svg` | Renderer SVG (`svg(Frame) -> str`) y helpers (`render`, `bar_chart`, `line_chart`). |
| `packages/ui` | `hemogram.ui` | Adaptador reusable `Frame` -> `ui.View` (rectángulos, líneas horizontales y verticales, texto), independiente del modelo de la app. |
| `packages/web` | `hemogram.web` | Puente reusable sobre `ui.web`: estado en cajas `std.hot` y helpers para los `@export` wasm. |
| `examples/playground` | `playground` | App web interactiva: alterna semanas, muestra/oculta valores (`bar_labels`) y dibuja con los paquetes. |

## Dependencias

- [Blood](https://github.com/anomalyco/blood) `0.0.19` (compilador y stdlib)
- Clang 16+ y `lld` (compilación nativa; `wasm-ld` para el target wasm32)
- Python 3 solo para servir el playground y el smoke test
- `packages/ui`, `packages/web` y el playground usan los paquetes de Blood `ui` y `ui.web`

Los paquetes de Blood se declaran en cada `package.blood`; `blood pkg lock`
resuelve el `package.lock` del workspace.

## Comandos reproducibles

Dentro de WSL (Ubuntu), desde la raíz del repo:

```sh
# Comprobación completa del workspace
blood check
blood test
blood lint hemogram hemogram.svg hemogram.ui hemogram.web playground

# Build WebAssembly del playground
blood build playground.main --target wasm32 --emit cdylib -o examples/playground/web/surface.wasm

# Servir el playground (ruta relativa al propio serve.py)
python3 examples/playground/serve.py 8124
# abrir http://localhost:8124/
```

Playground:

- Botón "Ver semana anterior / esta semana": alterna los datos.
- Botón "Ocultar / Mostrar valores": controla las etiquetas numéricas de las barras.
- Título de la página: Playground.

Smoke test opcional (requiere Playwright Chromium y Pillow):

```sh
python3 examples/playground/smoke.py http://localhost:8124/
```

## Integrar el núcleo

Para calcular la geometría basta con el paquete `hemogram`. La llamada
`hemogram.layout(chart)` devuelve un `Frame` con las dimensiones y la lista
ordenada de primitivas. Un renderizador propio puede recorrer `frame.prims`
sin importar Blood UI. Para probar únicamente el núcleo, ejecuta
`blood test packages/core`.

Las funciones de salida SVG se han trasladado a `hemogram.svg`. Usa
`hemogram.svg.render(chart)` para un gráfico o `hemogram.svg.svg(frame)`
para un frame ya calculado. El adaptador de Blood UI actual está orientado a
barras. Omite las diagonales y representa los círculos con el estilo de
rectángulo proporcionado por la aplicación.
