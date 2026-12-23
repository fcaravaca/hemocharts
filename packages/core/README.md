# Hemogram core

El paquete `hemogram` convierte datos en un `Frame` independiente del entorno.
Las coordenadas se expresan en unidades del lienzo con origen arriba a la izquierda.
El eje Y de pantalla crece hacia abajo. El paquete no necesita DOM, GPU, SVG ni Blood UI.

## Construcción rápida y validación

```blood
let line = hemogram.values([5.0, 7.0, 3.0])
let bars = hemogram.categories(["Ene", "Feb"], [12.0, 17.0])
let scatter = hemogram.xy([hemogram.Point { x: 1.5, y: 2.5 }])
let gaps = hemogram.gapped_values([.Some(3.0), .Some(1.0), .None, .Some(7.0), .Some(6.0)])
let issues = hemogram.validate(gaps)
```

Las variantes `values_with`, `categories_with` y `xy_with` admiten `Options` como último
argumento. Las categorías sin nombre muestran su índice. `validate` es opcional y
devuelve una lista de problemas con `field` y `message`. Su perfil de visualización
avisa de dimensiones mayores de 16.384 unidades y más de 1.000 marcas solicitadas.
No se ejecuta en cada llamada a `layout`.

Para muestras opcionales, `validate_values` comprueba los números presentes y
`segments` devuelve rangos contiguos semiabiertos. `gapped_values` produce una sola
serie de línea con cortes en `Series.breaks`. El índice de selección se refiere al
vector compacto de puntos. El campo X conserva el índice original. Un tramo de
un solo punto no dibuja segmentos.

## Barras y selección

```blood
let chart = hemogram.Chart {
    x: hemogram.Axis { kind: .Category, categories: ["Lun", "Mar"] }
    series: [
        hemogram.Series {
            kind: .Bar, stack: "ventas", name: "Local",
            points: [hemogram.Point { x: 0.0, y: 3.0 }, hemogram.Point { x: 1.0, y: 5.0 }]
        },
        hemogram.Series {
            kind: .Bar, stack: "ventas", name: "Web",
            points: [hemogram.Point { x: 0.0, y: 4.0 }, hemogram.Point { x: 1.0, y: 2.0 }]
        }
    ]
}
let frame = hemogram.themed(chart, hemogram.Theme.dark())
let selected = hemogram.hit_test(frame, 120.0, 100.0, 2.0)
```

- `layout(chart)` mantiene el aspecto clásico. `themed(chart, theme)` permite ajustar
  paleta, fondo, ejes, cuadrícula y tamaño de letra. Los colores por defecto
  `#b3001b` y `#ffffff` son los que el tema sustituye. Usa fondo vacío para transparencia.
- Cada barra ocupa la categoría de su **índice**. Alinea los datos de las series por posición.
  Las series sin clave de apilado se agrupan lado a lado. Cada clave no vacía reserva
  una columna independiente y suma positivos y negativos por separado.
- `hit_test` recibe coordenadas del frame y una tolerancia en las mismas unidades.
  Devuelve `.None` o `.Some(hit)`. Los índices desde cero `hit.series`, `hit.point`
  y `hit.prim` identifican la serie, el dato y la primitiva. Los segmentos corresponden
  al punto de llegada. Prevalece el último elemento dibujado. Texto, ejes, leyenda y
  fondo no participan. Conserva el orden de `frame.prims` para que los índices sigan siendo válidos.

## Temas

Además de `Theme.light()` y `Theme.dark()`, hay dos temas inspirados en la paleta de
tinta de [blood-lang.org](https://blood-lang.org):

- `Theme.blood()`: lienzo negro `#090909`, cuadrícula fina `#23211e`, ejes `#343230`,
  texto `#e3e1dd` y paleta encabezada por el rojo sangre `#ff4057` (`#ff8fb1`,
  `#e3e1dd`, `#ffe6a3`, `#a2a2a2`, `#e84c61`). Alto contraste y mucho espacio negativo.
- `Theme.blood_paper()`: variante invertida «papel de sello» para fondos claros o
  impresión: fondo `#eae8e2`, tinta `#090909` en ejes y texto, cuadrícula `#cbc7bf`
  y el mismo acento `#ff4057`.

```blood
let frame = hemogram.themed(chart, hemogram.Theme.blood())
let printed = hemogram.themed(chart, hemogram.Theme.blood_paper())
```

## Tipos de gráfico

| API | Datos y comportamiento |
| --- | --- |
| `.Line`, `.Step`, `.Smooth` | Unen los puntos en el orden recibido con rectas, escalones o curvas cúbicas con tangentes horizontales. |
| `.Area`, `.Stem` | Relleno hasta la base o tallos individuales con marcador. |
| `.Scatter`, `.Bubble` | Marcadores de radio fijo o de radio indicado por `Point.radius` en unidades de pantalla. |
| `.Bar` | Barras de categorías simples, agrupadas, apiladas o agrupadas por pila. |
| `pie(slices, opts)`, `doughnut(slices, opts, hole)` | Sectores en sentido horario desde arriba. `Slice { value, color }`. Se omiten pesos no positivos. El agujero es una fracción del radio. |
| `radar(series, maximum, opts)` | Tres o más ejes con máximo común positivo. La primera serie fija la longitud. Se omiten series de otra longitud. |
| `heatmap(rows, palette, opts)` | Matriz numérica por filas y paleta discreta. La selección devuelve fila y columna. |

Las funciones de gráficos radiales y matrices devuelven un frame transparente con sus
propios colores. Los ejes y temas de `Chart` corresponden a los gráficos cartesianos.

## Escalas y geometría

- `.Log` usa base diez. En líneas y dispersión se omiten valores no positivos. Un
  dato inválido interrumpe la línea. Para las barras utiliza X categórica.
- `.Time` usa segundos Unix en UTC. Las marcas se alinean a intervalos fijos.
  Los intervalos largos son duraciones aproximadas, sin ajuste a meses naturales.
- `project` transforma un valor del dominio al rango de salida. `Axis.range` resuelve
  dominio y marcas. `Axis.tick_text` formatea cada etiqueta.
- `flatten(path)` convierte `.Curve`, `.Polygon` y `.Arc` en líneas y rectángulos
  compatibles con `Prim`. Los ángulos están en radianes desde el eje X positivo.
  La aproximación usa 16 segmentos por curva. Para polígonos ortogonales se
  calculan los intervalos exactos entre vértices. Para lados oblicuos se muestrea
  el eje más corto en hasta 256 franjas. Una franja puede contener varios rectángulos
  en figuras cóncavas. Los tramos de área de anchura inferior a un píxel se aproximan
  por su altura media, separando las partes a cada lado de la base.

## Ejes duales y leyenda

`Series.secondary = true` vincula una serie a `Chart.y2`, con dominio, marcas y
claves de apilado independientes del eje izquierdo. El eje derecho aparece cuando
al menos una serie lo selecciona. `Frame` expone `x_map`, `y_map` e `y2_map` como
`AxisMap { kind, lo, hi, start, end }` para pasar entre dominio de datos y píxeles.

La leyenda reserva su propio espacio antes de calcular el área de dibujo.
`Frame.legend_items` guarda las zonas pulsables y `legend_hit(frame, x, y)`
devuelve el índice de serie bajo el cursor (o `.None`). Los nombres demasiado
largos se recortan a la anchura disponible.

## Viewport, selección rectangular y animación

`Window { lo, hi }`, `zoom_window`, `pan_window`, `unproject` y `view_chart`
implementan zoom anclado, desplazamiento y proyección inversa para `.Linear`,
`.Category`, `.Log` y `.Time`. Compón `view_chart` con `layout` para volver a
dibujar la ventana resultante:

```blood
let .Some(xm) = frame.x_map else { return }
let win = zoom_window(xm.kind, Window { lo: xm.lo, hi: xm.hi }, anchor, 2.0)
let zoomed = layout(view_chart(chart, win, Window { lo: y_lo, hi: y_hi }))
```

- `select_rect(frame, x0, y0, x1, y1)` devuelve los `Hit` cuyas primitivas
  intersecan la caja, en orden de pintado (el mismo orden que `frame.hits`) y
  deduplicados por `(series, point)`, conservando el primer `Hit` de cada par.
  Admite arrastre inverso y no selecciona texto ni ejes.
- `interpolate(from, to, t)` e `interpolate_eased(from, to, t, easing)` interpolan
  geometrías de topología compatible, conservan la identidad de `hits` y
  reconstruyen el índice espacial. Con topologías distintas aplican un cambio discreto.
  `Easing` ofrece `Linear`, `EaseIn`, `EaseOut` y `EaseInOut`.

## Índice espacial

Con 64 o más elementos interactivos se construye un índice de rejillas de varias
resoluciones y bandas para formas alargadas. Cada elemento ocupa como máximo
cuatro celdas. La consulta prueba la geometría exacta de las primitivas candidatas.
En solapamientos densos el coste aún puede ser lineal. Con pocos elementos,
tolerancias grandes o sin índice se utiliza el recorrido inverso.

Para una salida estática usa `Chart { index_hits: false, .. }`. Si construyes
un frame manualmente o cambias sus primitivas o el orden de selección, llama a
`hemogram.reindex(mut frame)` antes de consultar. Cambios de longitud invalidan
automáticamente la búsqueda indexada. Una edición en el mismo sitio con la misma
longitud requiere reconstruir el índice.

Desde la raíz del repositorio ejecuta `blood check hemogram`, `blood test packages/core`
y `blood lint hemogram`. Si un consumidor enumera exhaustivamente los casos de
`SeriesKind` o `AxisType`, debe incluir las nuevas variantes.
