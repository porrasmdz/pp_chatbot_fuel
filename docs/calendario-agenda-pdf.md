# Calendario agenda PDF

La agenda se dibuja sobre una instancia `jsPDF` existente. Recibe el objeto `calendario` por parámetro; no obtiene datos de Google Sheets ni de `AlertasService`.

Los datos ficticios usados por las pruebas unitarias están en `tests/fixtures/calendario-agenda-noviembre-2026.mjs`.

## Uso con la plantilla corporativa

```ts
const reporte = new ReportesPdfService({
  caratula: { titulo: "Agenda de repostajes", fechaEmision: "13/11/2026" },
});
reporte.agregarEncabezado({ titulo: "Agenda de repostajes" });
reporte.agregarTitulo("Agenda mensual");
reporte.agregarCalendarioAgenda(calendario);
const pdf = reporte.generarBuffer();
```

`calendario` debe tener `mes`, `anio` y `dias` con la forma de `DatosCalendarioAgenda` en `src/calendario-agenda-pdf.ts`. Los días sin eventos usan `eventos: []`. El componente representa `tiposAlerta` y `cantidadAlertas` recibidos; no calcula alertas. Cuando se conecte el servicio real, basta con pasar `respuesta.calendario` a `agregarCalendarioAgenda`.

Para usarlo fuera de la plantilla, llamar a `CalendarioAgendaPDF.render(doc, { calendario, startY, marginX, contentWidth, bottomY, onNewPage })`. Devuelve `endY` y `paginasAgregadas`.

El calendario superior ocupa el ancho del contenido y escala su altura con ese ancho. El día actual se muestra en rojo. Las páginas siguientes continúan directamente con la agenda, sin repetir el calendario ni el encabezado del módulo. La placa y el empleado se dibujan juntos en un renglón cuando caben.
