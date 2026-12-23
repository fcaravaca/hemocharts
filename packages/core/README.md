# Hemogram core

El paquete `hemogram` convierte datos en un `Frame` independiente del entorno.
Las coordenadas se expresan en unidades del lienzo con origen arriba a la izquierda.
El eje Y de pantalla crece hacia abajo. El paquete no necesita DOM, GPU, SVG ni Blood UI.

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
  La aproximación usa 16 segmentos por curva y hasta 256 franjas por relleno.
  El número de primitivas crece con el número de áreas y la resolución del relleno.
  La búsqueda de selección recorre las primitivas interactivas en orden inverso.

Desde la raíz del repositorio ejecuta `blood check hemogram`, `blood test packages/core`
y `blood lint hemogram`. Si un consumidor enumera exhaustivamente los casos de
`SeriesKind` o `AxisType`, debe incluir las nuevas variantes.
