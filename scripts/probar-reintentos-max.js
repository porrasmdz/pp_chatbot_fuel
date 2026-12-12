import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ReportesPdfService } from "../dist/reportes-pdf-service.js";
import { adaptarDatosReporte } from "../dist/reporte-data-adapter.js";
import { resultadoAlertasNoviembre2026 } from "../tests/fixtures/resultado-alertas-noviembre-2026.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const destino = resolve(raiz, "output/revision/reintentos-max-vista-previa.pdf");
const entrada = structuredClone(resultadoAlertasNoviembre2026);
entrada.alertas = [
  { id: "PREVIA_REINTENTO_1", tipo: "REINTENTOS_MAX", alcance: "DIA",
    fecha: "2026-11-06", hora: "10:15", placa: null, empleado: null,
    descripcion: "Aclaración por texto agotada tras tres intentos inválidos; requiere revisión manual",
    origen: "REINTENTOS_MAX", detalles: { contacto: "CONTACTO-001",
      ultimoErrorEnviado: "Falta PLACA. Corrige y envía todos los campos solicitados antes de que termine el tiempo.",
      ultimoTextoRecibido: "PLACA TEST-001" } },
  { id: "PREVIA_REINTENTO_2", tipo: "REINTENTOS_MAX", alcance: "DIA",
    fecha: "2026-11-13", hora: "12:30", placa: null, empleado: null,
    descripcion: "Aclaración por texto agotada tras tres intentos inválidos; requiere revisión manual",
    origen: "REINTENTOS_MAX", detalles: { contacto: "CONTACTO-002",
      ultimoErrorEnviado: "COMBUSTIBLE debe incluir un porcentaje entre 0 y 100 (ej.: medio 50%). Corrige y envía todos los campos solicitados antes de que termine el tiempo.",
      ultimoTextoRecibido: "COMBUSTIBLE: medio" } },
  { id: "PREVIA_REINTENTO_3", tipo: "REINTENTOS_MAX", alcance: "DIA",
    fecha: "2026-11-20", hora: "19:05", placa: null, empleado: null,
    descripcion: "Aclaración por texto agotada tras tres intentos inválidos; requiere revisión manual",
    origen: "REINTENTOS_MAX", detalles: { contacto: "CONTACTO-003",
      ultimoErrorEnviado: "Falta KILOMETRAJE. Falta COMBUSTIBLE. Corrige y envía todos los campos solicitados antes de que termine el tiempo.",
      ultimoTextoRecibido: "No se ve bien" } },
];
entrada.resumen.totalAlertas = entrada.alertas.length;
const datos = adaptarDatosReporte(entrada);
const reporte = new ReportesPdfService({
  caratula: { titulo: "VISTA PREVIA · REINTENTOS MÁXIMOS",
    subtitulo: "Datos ficticios para revisar el diseño", alineacion: "izquierda",
    etiquetaPeriodo: "Período de ejemplo", lineasPeriodo: ["01 al 30 de noviembre de 2026"] },
  tituloSeccion: { numeracion: "romanos" },
});
reporte.agregarEncabezado({ titulo: "Incidencias de repostaje", subtitulo: "Vista previa de REINTENTOS_MAX" });
reporte.agregarPiePagina({ texto: "Global Crops  |  Vista previa" });
reporte.agregarTitulo("Alertas");
reporte.agregarAlertasVisual(datos.alertas, datos.periodo);
await mkdir(dirname(destino), { recursive: true });
await writeFile(destino, reporte.generarBuffer());
console.log(`[OK] Vista previa creada: ${destino}`);
console.log("[INFO] Se usaron tres casos ficticios. No se envió ningún correo.");
