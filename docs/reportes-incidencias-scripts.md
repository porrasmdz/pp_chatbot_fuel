# Reportes diarios, semanales y mensuales de incidencias

Los tres comandos usan `AlertasService`, `ReporteDataAdapter`, `CalendarioAgendaPDF`, `AlertasVisualPDF` y `ReportesPdfService`. Comparten `scripts/reporte-incidencias.js`; únicamente cambia el período. La consulta a Google Sheets es de solo lectura.

## Preparación

```bash
npm install
npm run build
```

Configure `GOOGLE_SPREADSHEET_ID` y `GOOGLE_APPLICATION_CREDENTIALS` en `.env` de la raíz o en el entorno. `MAIN_SHEETS_URL` es opcional y permite incluir un enlace clicable en las fuentes de las alertas. Los scripts cargan `.env` desde la raíz aunque se ejecuten desde otro directorio.

## Ejecutar

```bash
node scripts/generar-reporte-del-dia.js
node scripts/generar-reporte-del-dia.js --fecha=2026-11-13

node scripts/generar-reporte-semanal.js
node scripts/generar-reporte-semanal.js --fecha=2026-11-13

node scripts/generar-reporte-mensual.js
node scripts/generar-reporte-mensual.js --mes=11 --anio=2026
```

Las fechas predeterminadas se calculan en `America/Guayaquil`. La semana va de lunes a domingo, incluso si cruza un mes o año. Los PDF se guardan en `output/` de la raíz con nombres que identifican el período.

Si `alertas.length` es cero y la consulta está completa, se informa el período y se termina con código `0`, sin crear ni sobrescribir un PDF. Una consulta fallida, con días faltantes o con errores de lectura o conciliación termina con código distinto de cero. El resumen no determina por sí solo si se genera un documento; si su conteo difiere de `alertas.length`, se registra una advertencia.

La portada utiliza una variante alineada a la izquierda, con título según el tipo de reporte, período en español y fecha de emisión. La configuración predeterminada de las demás portadas sigue centrada. La agenda dibuja solo los días consultados; `AlertasService` calcula las alertas para el rango completo solicitado. El orquestador no filtra alertas mensuales para obtener reportes diarios o semanales ni prorratea presupuestos.

El contenido y el índice siguen este orden, con numeración romana: **I. Indicadores, II. Alertas, III. Calendario**. El encabezado corporativo se repite cuando cualquiera de las tres secciones continúa en otra página.

Dentro de cada sección, los títulos de segundo nivel se numeran desde `1.` y aparecen en la tabla de contenidos con sangría: apartados de indicadores, incidencias y agenda de cada mes. Las incidencias se muestran primero en rojo, luego en ámbar y finalmente los demás colores, sin alterar el JSON recibido. Las filas de números del calendario pequeño tienen mayor separación vertical.

La salida de `AlertasService` incluye `repostajesAnteriores` para cada pico, obtenidos de los cinco registros previos de la misma placa en Matriz. Si no están los cinco registros, informa un error de conciliación y el orquestador no genera el reporte.

## Pruebas

```bash
node --import tsx --test tests/reporte-incidencias-scripts.test.ts
```

Estas pruebas usan respuestas controladas y no consultan Google Sheets. Cubren los tres períodos, una semana entre años, ausencia de alertas, preservación de un PDF previo y respuestas fallidas o incompletas.
