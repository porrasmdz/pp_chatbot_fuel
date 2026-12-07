# Reportes diarios, semanales y mensuales de incidencias

Los tres comandos usan `AlertasService`, `ReporteDataAdapter`, `CalendarioAgendaPDF`, `AlertasVisualPDF` y `ReportesPdfService`. Comparten `scripts/reporte-incidencias.js`; únicamente cambia el período. La consulta a Google Sheets es de solo lectura.

## Preparación

```bash
npm install
npm run build
```

Configure `GOOGLE_SPREADSHEET_ID` y `GOOGLE_APPLICATION_CREDENTIALS` en `.env` de la raíz o en el entorno. `MAIN_SHEETS_URL` es opcional y permite incluir un enlace clicable en las fuentes de las alertas. Los scripts cargan `.env` desde la raíz aunque se ejecuten desde otro directorio.

Para enviar automáticamente el PDF adjunto por Gmail al finalizar, configura también:

```dotenv
REPORT_EMAIL_SENDER=cuenta.automatizada@gmail.com
REPORT_EMAIL_APP_PASSWORD=contraseña_de_aplicación
REPORT_EMAIL_RECIPIENT=destinatario@ejemplo.com
```

Crea la cuenta emisora de Gmail y activa la verificación en dos pasos; después genera una [contraseña de aplicación](https://support.google.com/mail/answer/185833?hl=es) para este servicio. Usa esa contraseña en `REPORT_EMAIL_APP_PASSWORD`, no la contraseña habitual de la cuenta. No publiques el `.env`. El envío usa `smtp.gmail.com` por TLS en el puerto 465. El asunto identifica el tipo y el período del reporte; el cuerpo explica el período y el PDF se adjunta con su nombre original.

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

## Programar en Ubuntu

`scripts/ejecutar-reportes-programados.sh` ejecuta el reporte diario cada día, el semanal **el 15 y el último día de cada mes**, y el mensual **el último día de cada mes**. En su primera ejecución procesa el día actual y la última fecha quincenal y mensual ya vencida, para recuperar una programación que todavía no estaba instalada. Guarda las fechas de control en `output/.ultimo-reporte-*`, evita ejecuciones simultáneas con `flock` y escribe logs en `output/logs/`. Si una consulta o el envío por correo falla, conserva la fecha en `output/.pendiente-reporte-*` y reintenta **ese mismo período** al día siguiente. Un período sin alertas cuenta como ejecución correcta, sin PDF ni correo.

En Ubuntu, instala `cron` y `flock` (paquete `util-linux`). Si ejecutas Node directamente en el servidor, instala las dependencias y compila con `npm ci && npm run build`. Para probar qué reportes corresponden hoy sin generarlos:

```bash
bash scripts/ejecutar-reportes-programados.sh --dry-run
```

Abre `crontab -e` y agrega **una sola línea**, reemplazando la ruta absoluta del proyecto. Cron lo invoca cada hora en el minuto 55; el propio script actúa únicamente a las **23:55 de America/Guayaquil**, aunque el servidor tenga otra zona horaria:

```cron
55 * * * * /usr/bin/env bash "/ruta/absoluta/al/proyecto/scripts/ejecutar-reportes-programados.sh"
```

Si usas la imagen del proyecto en Docker Compose, reconstruye primero la imagen con el Dockerfile actualizado (o despliega la nueva imagen publicada) y usa esta línea en su lugar:

```bash
docker build -t ghcr.io/porrasmdz/pp_chatbot_fuel:latest .
```

```cron
55 * * * * REPORT_RUNNER=docker /usr/bin/env bash "/ruta/absoluta/al/proyecto/scripts/ejecutar-reportes-programados.sh"
```

El modo Docker monta `output/` del host en `/app/output`, de modo que los PDF y logs permanecen fuera del contenedor temporal. Para ejecutar lo pendiente manualmente, usa `bash scripts/ejecutar-reportes-programados.sh --run-now`. Si Node se instaló mediante `nvm`, establece `NODE_BIN` con la ruta absoluta del ejecutable en la entrada de cron.

La fecha de corte del semanal es el 15 o el último día, pero el script existente sigue mostrando **la semana que contiene esa fecha**. Puede incluir días posteriores al corte y dejar otras semanas sin reporte. Para cubrir exactamente cada quincena sería necesario un reporte quincenal con rango del 1 al 15 y del 16 al último día; esta programación no cambia el período de negocio del script semanal. El mensual sí consulta el mes calendario correspondiente al último día.

Si `alertas.length` es cero y la consulta está completa, se informa el período y se termina con código `0`, sin crear ni sobrescribir un PDF. Una consulta fallida, con días faltantes o con errores de lectura o conciliación termina con código distinto de cero. El resumen no determina por sí solo si se genera un documento; si su conteo difiere de `alertas.length`, se registra una advertencia.

Cuando hay alertas, el correo se envía después de guardar el PDF. Si Gmail falla o falta configuración, el PDF permanece en `output/`, se registra el fallo y el comando termina con código distinto de cero. Una nueva ejecución genera nuevamente el reporte e intenta enviarlo otra vez.

La portada utiliza una variante alineada a la izquierda, con título según el tipo de reporte, período en español y fecha de emisión. La configuración predeterminada de las demás portadas sigue centrada. La agenda dibuja solo los días consultados; `AlertasService` calcula las alertas para el rango completo solicitado. El orquestador no filtra alertas mensuales para obtener reportes diarios o semanales ni prorratea presupuestos.

El contenido y el índice siguen este orden, con numeración romana: **I. Indicadores, II. Alertas, III. Calendario**. El encabezado corporativo se repite cuando cualquiera de las tres secciones continúa en otra página.

Dentro de cada sección, los títulos de segundo nivel se numeran desde `1.` y aparecen en la tabla de contenidos con sangría: apartados de indicadores, incidencias y agenda de cada mes. Las incidencias se muestran primero en rojo, luego en ámbar y finalmente los demás colores, sin alterar el JSON recibido. Las filas de números del calendario pequeño tienen mayor separación vertical.

La salida de `AlertasService` incluye `repostajesAnteriores` para cada pico, obtenidos de los cinco registros previos de la misma placa en Matriz. Si no están los cinco registros, informa un error de conciliación y el orquestador no genera el reporte.

## Pruebas

```bash
node --import tsx --test tests/reporte-incidencias-scripts.test.ts
```

Estas pruebas usan respuestas controladas y no consultan Google Sheets ni envían correos reales. Cubren los tres períodos, una semana entre años, ausencia de alertas, preservación de un PDF previo y respuestas fallidas o incompletas.
