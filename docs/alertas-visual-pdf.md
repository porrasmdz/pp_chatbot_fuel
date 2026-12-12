# AlertasVisualPDF y ReporteDataAdapter

Estos módulos representan una respuesta **ya calculada** de `AlertasService`. No consultan hojas, no calculan alertas ni crean un reporte completo. El adaptador no depende de jsPDF; el componente visual recibe un documento jsPDF existente.

Los datos ficticios usados por las pruebas unitarias están en `tests/fixtures/resultado-alertas-noviembre-2026.mjs`. El fixture incluye 30 días, seis repostajes y nueve alertas, incluidas dos de alcance acumulativo sin fecha puntual.

## Adaptar datos

```ts
import { adaptarDatosReporte } from "./reporte-data-adapter.js";

const datosPDF = adaptarDatosReporte(resultadoAlertas);
```

`resultadoAlertas` debe contener `fechaGeneracion`, `periodo`, `resumen`, `calendario`, `alertas`, `erroresLectura` y `erroresConciliacion`. `periodo` trae fechas `YYYY-MM-DD` ya determinadas por el servicio que produce la respuesta. El adaptador valida la estructura, conserva el resumen y los errores, copia los datos sin mutar la entrada y agrega `titulo`, `color` e `icono` a cada alerta. El calendario puede ser un mes o `{ meses: [...] }`. Todos los campos originales de días, eventos y alertas quedan disponibles; los duplicados por `idRegistro` o por `id` se consolidan y sus originales se preservan. Si falta `calendario`, lanza un error explícito porque no puede completar una agenda a partir de alertas aisladas.

Para un día o una semana se debe pasar la respuesta del servicio **calculada para ese período**. El adaptador no recorta calendarios mensuales ni recalcula alertas acumulativas.

## Dibujar alertas

```ts
import { AlertasVisualPDF } from "./alertas-visual-pdf.js";

const resultado = AlertasVisualPDF.render(doc, {
  alertas: datosPDF.alertas,
  periodo: datosPDF.periodo,
  startY: 35,
  marginX: 16,
  contentWidth: 178,
  bottomY: 278,
  enlaceHoja: process.env.MAIN_SHEETS_URL,
  theme: { fuente: "helvetica" },
  onNewPage: () => { doc.addPage(); return 35; },
});
// resultado: { endY, paginasAgregadas }
```

`doc` es una instancia jsPDF existente. `bottomY` y `onNewPage` son opcionales. El callback debe crear la página y devolver la coordenada vertical donde puede continuar el contenido. Las alertas largas continúan en páginas nuevas; el encabezado de período se dibuja solo al inicio. El componente también dibuja un estado vacío.

Para reutilizar la tabla de `ReportesPdfService` en los repostajes vinculados, la integración de la plantilla pasa un callback `onTable`. La tabla se crea con `mostrarLeyenda: false` e `indexable: false`; cuando se usa el componente directamente sin callback, se dibuja la misma estructura sobre el documento jsPDF recibido.

Los repostajes involucrados usan la misma tabla compacta, ordenada cronológicamente. «Datos de respaldo» usa una tabla de dos columnas (dato y valor), y «Desglose por vehículo» una de tres (placa, gasto y repostajes). Ambas ocupan el ancho del bloque de alerta, sin leyenda ni entrada en el índice. El presupuesto idéntico que llega en dos campos se muestra una sola vez.

Las filas de `FOTOS_SIN_NITIDEZ` dentro del período generan alertas «Foto con observaciones». En el PDF se agrupan en una sola tabla con fecha y hora de recepción, tipo de foto, porcentaje de nitidez, contacto y el motivo registrado, cuando existe. La hoja no identifica placa ni repostaje, por lo que estos datos no se atribuyen a ningún vehículo. Cada fila se cuenta una vez y marca su día en la agenda; si es la única incidencia del período, el reporte también se genera.

Las filas de `REINTENTOS_MAX` generan alertas «Aclaraciones sin validar». El informe las agrupa en una sola tabla con fecha, hora, contacto y el último error enviado. Se cuentan y marcan sus días en la agenda, sin atribuirlas a una placa o repostaje. La hoja es opcional hasta que ocurra el primer caso; el bot la crea cuando necesita registrar uno. El texto final del usuario y los campos solicitados permanecen en la hoja para revisión manual.

Para revisar el diseño sin enviar correo ni consultar datos reales, ejecuta `node scripts/probar-reintentos-max.js`. El PDF de ejemplo queda en `output/revision/reintentos-max-vista-previa.pdf` y contiene tres casos ficticios claramente identificados en la portada.

En el detalle visual del reporte, todas las incidencias `REPOSTAJE_VIERNES` del período comparten un solo encabezado y una tabla con fecha, hora, placa, empleado y evidencias de cada repostaje. Las referencias se ordenan cronológicamente y se deduplican por `idRegistro`. El arreglo original y el conteo de alertas permanecen intactos; el índice registra una sola entrada para este grupo.

La tabla admite `paddingCelda` y `altoMinimoFila` por componente. La tabla de repostaje usa valores compactos y fuente de 6,8 pt. Las fechas se presentan como `dd/mm/aaaa` y las horas en formato de 24 horas `HH:MM`, sin cambiar los valores normalizados.

Para un pico, `repostajesAnteriores` puede venir en la alerta o en `detalles`. `AlertasService` agrega los cinco registros previos de la misma placa desde Matriz y el componente los muestra en una tabla antes de «Datos de respaldo». El fixture de demostración utiliza referencias ficticias.

La sección «Fuente» muestra el nombre de la hoja y un vínculo clicable. `ReportesPdfService` lee `MAIN_SHEETS_URL` y lo inyecta como vínculo general; una alerta puede aportar `enlaceHoja` o `urlHoja` para reemplazarlo. El componente visual no lee variables de entorno.

La plantilla `ReportesPdfService` ofrece `agregarAlertasVisual(datosPDF.alertas, datosPDF.periodo)`, que ya inyecta su tema, márgenes y paginación. `CATALOGO_ALERTAS` en `src/alertas-visual-catalogo.ts` define los siete tipos, colores e iconos vectoriales, sin clasificación de prioridad.

Para la integración futura, obtenga la respuesta real de `AlertasService` para el período deseado y pásela directamente a `adaptarDatosReporte`. Entregue `datosPDF.calendario` a la agenda y `datosPDF.alertas` junto con `datosPDF.periodo` al componente visual. No se requiere cambiar estos componentes ni importar el servicio en ellos.
