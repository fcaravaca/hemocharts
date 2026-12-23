# hemogram

Librería de gráficas escrita en Blood: un núcleo puro que convierte datos en un
`Frame` de primitivas de dibujo, renderers enchufables (SVG, Blood UI) y un
playground interactivo compilado a WebAssembly.

Doce tipos de gráfico en el playground: barras, agrupadas, apiladas, línea,
suave, escalones, área, dispersión, burbujas, eje doble, anillo y mapa de calor.
El núcleo añade tallos, tarta, radar, ejes lineal/categórico/logarítmico/tiempo
y los temas `Theme.blood()` y `Theme.blood_paper()` (además de `light()` y
`dark()`).

## Estructura

| Ruta | Paquete | Contenido |
| --- | --- | --- |
| `packages/core` | `hemogram` | Modelo (`Chart`, `Series`, `Axis`, `Annotation`), escalas, ticks, temas, layout a `Frame`/`Prim`, `hit_test`, `select_rect`, zoom/pan e interpolación. Sin dependencias ni render. |
| `packages/svg` | `hemogram.svg` | Renderer SVG (`svg(Frame) -> str`) y helpers (`render`, `bar_chart`, `line_chart`). |
| `packages/ui` | `hemogram.ui` | Adaptadores `Frame` -> `ui.View`: `adapter_canvas` (`parse_color`, `paint_prim`, `paint_colored`) pinta con colores del frame, y `adapter` (`paint`) usa estilos propios de la app. |
| `packages/web` | `hemogram.web` | Puente reusable sobre `ui.web`: estado en cajas `std.hot` y helpers `open`/`close`/`step`/`edit`/`read_*` para los `@export` wasm. |
| `examples/playground` | `playground` | App web interactiva sobre `adapter_canvas`: 12 gráficos, 4 temas, zoom/pan, tramado, hover, leyenda pulsable, vistas JSON/código y benchmarks de prims/hits. |
| `examples/gallery` | `gallery` | Galería SVG de los tipos del núcleo (`html()`; `web.html` es la página generada). |
| `examples/preview` | `preview` | Página de presentación en estilo Blood ink/paper (`preview.html`) con métricas de prims/hits. |

## Dependencias

- [Blood](https://github.com/anomalyco/blood) `0.0.19` (compilador y stdlib)
- Clang 16+ y `lld` (compilación nativa; `wasm-ld` para el target wasm32)
- Python 3 solo para servir el playground y el smoke test

Los paquetes de Blood se declaran en cada `package.blood`; `blood pkg lock`
resuelve el `package.lock` del workspace.

## Comandos reproducibles

Desde la raíz del repo en WSL (Ubuntu), **en serie** (no paralelizar builds de Blood):

```sh
export PATH="$HOME/.blood/bin:$PATH"

# Comprobación completa del workspace
blood check
blood test
blood lint hemogram && blood lint hemogram.svg && blood lint hemogram.ui && blood lint hemogram.web && blood lint playground && blood lint gallery && blood lint preview

# Build WebAssembly del playground
blood build examples/playground --target wasm32 --emit cdylib -o examples/playground/web/surface.wasm

# Servir el playground (ruta relativa al propio serve.py)
python3 examples/playground/serve.py 8124
# abrir http://127.0.0.1:8124/
```

Ejemplos SVG (sin UI ni Wasm):

```sh
blood run gallery.main    # escribe la galería HTML por stdout (examples/gallery/web.html)
blood run preview.main    # escribe preview.html
```

Playground:

- Pestañas `ink` / `paper` / `claro` y vista `JSON`; botón `tema` alterna los cuatro temas.
- `<` / `>` recorren los 12 tipos de gráfico; `semana -/+`, `valores on/off`,
  `zoom +/-`, `pan </>`, `reset`, `trama` y `Ver código` controlan la vista.
- Hover sobre la geometría y clic en la leyenda togglean series; la franja de
  barras y los contadores `prims`/`hits` muestran los datos reales del frame.

Smoke test (requiere Playwright Chromium y Pillow; en este WSL usa las libs de `/tmp/hg-browser-libs`):

```sh
LD_LIBRARY_PATH=/tmp/hg-browser-libs/usr/lib/x86_64-linux-gnu python3 examples/playground/smoke.py http://127.0.0.1:8124/
```

## Integrar el núcleo

Para calcular la geometría basta con el paquete `hemogram`:

```blood
let theme = hemogram.Theme.blood()
let frame = hemogram.themed(chart, theme)
```

`hemogram.layout(chart)` devuelve un `Frame` con dimensiones, `prims`, `hits`,
`legend_items` y `x_map`/`y_map`/`y2_map`. Un renderizador propio puede recorrer
`frame.prims` sin importar Blood UI. Para probar solo el núcleo:
`blood test packages/core`.

La salida SVG está en `hemogram.svg`: `hemogram.svg.render(chart)` para un
`Chart` o `hemogram.svg.svg(frame)` para un frame ya calculado. El adaptador de
Blood UI (`hemogram.ui.adapter_canvas.paint_colored`) respeta los colores del
frame y el estilo de tinta; `hemogram.ui.adapter.paint` permite aportar estilos
propios. Consulta `packages/core/README.md` para la API de temas, escalas,
selección rectangular y orden de índices.
