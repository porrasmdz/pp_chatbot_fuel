import { mkdir, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { enviarReportePorCorreo } from "./reporte-email.js";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ZONA = "America/Guayaquil";
const NOMBRES = { diario: "diario", semanal: "semanal", mensual: "mensual" };

function fechaValida(valor) {
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const fecha = new Date(`${valor}T12:00:00Z`);
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === valor;
}

export function fechaGuayaquil(instante = new Date()) {
  const partes = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(instante).map((parte) => [parte.type, parte.value]));
  return `${partes.year}-${partes.month}-${partes.day}`;
}

export function fechaLarga(valor) {
  if (!fechaValida(valor)) throw new Error(`Fecha inválida: ${valor}`);
  return new Intl.DateTimeFormat("es-EC", { timeZone: "UTC", day: "2-digit",
    month: "long", year: "numeric" }).format(new Date(`${valor}T12:00:00Z`));
}

function argumentosPermitidos(tipoReporte, argumentos) {
  const permitidos = tipoReporte === "mensual" ? new Set(["mes", "anio"]) : new Set(["fecha"]);
  const valores = new Map();
  for (const argumento of argumentos) {
    const coincidencia = /^--([a-z]+)=(.+)$/.exec(argumento);
    if (!coincidencia || !permitidos.has(coincidencia[1]) || valores.has(coincidencia[1])) {
      throw new Error(`Argumento no válido para el reporte ${tipoReporte}: ${argumento}`);
    }
    valores.set(coincidencia[1], coincidencia[2]);
  }
  return valores;
}

export function resolverPeriodo(tipoReporte, argumentos = [], ahora = new Date()) {
  if (!(tipoReporte in NOMBRES)) throw new Error(`Tipo de reporte no válido: ${tipoReporte}`);
  const valores = argumentosPermitidos(tipoReporte, argumentos);
  const hoy = fechaGuayaquil(ahora);
  if (tipoReporte === "mensual") {
    const mes = valores.has("mes") ? Number(valores.get("mes")) : Number(hoy.slice(5, 7));
    const anio = valores.has("anio") ? Number(valores.get("anio")) : Number(hoy.slice(0, 4));
    if (!Number.isInteger(mes) || mes < 1 || mes > 12 || !Number.isInteger(anio)
      || anio < 1000 || anio > 9999 || (valores.has("mes") && !/^\d{1,2}$/.test(valores.get("mes")))
      || (valores.has("anio") && !/^\d{4}$/.test(valores.get("anio")))) {
      throw new Error("Mes o año inválido; usa --mes=11 --anio=2026");
    }
    const inicio = `${anio}-${String(mes).padStart(2, "0")}-01`;
    const ultimo = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
    return { inicio, fin: `${anio}-${String(mes).padStart(2, "0")}-${ultimo}` };
  }
  const referencia = valores.get("fecha") ?? hoy;
  if (!fechaValida(referencia)) throw new Error("Fecha inválida; usa --fecha=YYYY-MM-DD");
  if (tipoReporte === "diario") return { inicio: referencia, fin: referencia };
  const fecha = new Date(`${referencia}T12:00:00Z`);
  const desplazamiento = (fecha.getUTCDay() + 6) % 7;
  fecha.setUTCDate(fecha.getUTCDate() - desplazamiento);
  const inicio = fecha.toISOString().slice(0, 10);
  fecha.setUTCDate(fecha.getUTCDate() + 6);
  return { inicio, fin: fecha.toISOString().slice(0, 10) };
}

export function nombreArchivo(tipoReporte, { inicio, fin }) {
  if (tipoReporte === "diario") return `reporte-diario-${inicio}.pdf`;
  if (tipoReporte === "semanal") return `reporte-semanal-${inicio}-al-${fin}.pdf`;
  if (tipoReporte === "mensual") return `reporte-mensual-${inicio.slice(0, 7)}.pdf`;
  throw new Error(`Tipo de reporte no válido: ${tipoReporte}`);
}

export function resolverPeriodoIndicadores({ fin }) {
  if (!fechaValida(fin)) throw new Error("Fecha de corte inválida para indicadores");
  return { inicio: `${fin.slice(0, 7)}-01`, fin };
}

function fechasDelPeriodo(inicio, fin) {
  const fechas = [];
  const cursor = new Date(`${inicio}T12:00:00Z`);
  while (cursor.toISOString().slice(0, 10) <= fin) {
    fechas.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return fechas;
}

function mesesDelCalendario(calendario) {
  if (!calendario || typeof calendario !== "object") throw new Error("Falta calendario en la respuesta");
  const meses = Array.isArray(calendario.meses) ? calendario.meses : [calendario];
  if (!meses.length || meses.some((mes) => !mes || !Array.isArray(mes.dias))) {
    throw new Error("El calendario de la respuesta está incompleto");
  }
  return meses;
}

function validarConsulta(resultado, periodo) {
  if (!resultado || typeof resultado !== "object" || !Array.isArray(resultado.alertas)
    || !Array.isArray(resultado.erroresLectura) || !Array.isArray(resultado.erroresConciliacion)
    || !resultado.resumen || typeof resultado.resumen !== "object"
    || !resultado.periodo || resultado.periodo.inicio !== periodo.inicio
    || resultado.periodo.fin !== periodo.fin
    || typeof resultado.fechaGeneracion !== "string") {
    throw new Error("La respuesta de alertas está incompleta o corresponde a otro período");
  }
  if (resultado.erroresLectura.length || resultado.erroresConciliacion.length) {
    const fallos = [...resultado.erroresLectura, ...resultado.erroresConciliacion];
    const detalle = fallos.slice(0, 2).map(error =>
      `${error.hoja ?? error.origen ?? "Datos"}${error.fila ? `, fila ${error.fila}` : ""}: ${error.motivo ?? "error sin detalle"}`).join("; ");
    throw new Error(`La consulta contiene ${resultado.erroresLectura.length} error(es) de lectura y ${resultado.erroresConciliacion.length} de conciliación. ${detalle}`);
  }
  if (resultado.alertas.some((alerta) => alerta.fecha !== null
    && (!fechaValida(alerta.fecha) || alerta.fecha < periodo.inicio || alerta.fecha > periodo.fin))) {
    throw new Error("La consulta contiene alertas fechadas fuera del período solicitado");
  }
  const meses = mesesDelCalendario(resultado.calendario);
  const disponibles = new Set(meses.flatMap((mes) => mes.dias.map((dia) => dia.fecha)));
  if (fechasDelPeriodo(periodo.inicio, periodo.fin).some((fecha) => !disponibles.has(fecha))) {
    throw new Error("El calendario no cubre todos los días del período consultado");
  }
  return meses;
}

function portada(tipoReporte, periodo, periodoIndicadores, fechaEmision) {
  const nombre = tipoReporte.toUpperCase();
  return {
    titulo: `REPORTE ${nombre} DE INCIDENCIAS`,
    subtitulo: "Control de repostajes y kilometraje",
    alineacion: "izquierda",
    etiquetaPeriodo: tipoReporte === "diario" ? "Fecha de consulta" : "Período de consulta",
    lineasPeriodo: tipoReporte === "diario" ? [fechaLarga(periodo.inicio)] : [
      `Fecha de inicio: ${fechaLarga(periodo.inicio)}`,
      `Fecha de fin:    ${fechaLarga(periodo.fin)}`,
    ],
    etiquetaAdicional: "Indicadores acumulados",
    lineasAdicionales: [`${fechaLarga(periodoIndicadores.inicio)} al ${fechaLarga(periodoIndicadores.fin)}`],
    fechaEmision,
  };
}

function textoPeriodo({ inicio, fin }) {
  return inicio === fin ? inicio : `${inicio} al ${fin}`;
}

/** Consulta un período ya definido y genera el PDF solo cuando hay alertas confiables. */
export async function generarReporteIncidencias({ tipoReporte, fechaInicio, fechaFin, rutaSalida,
  dependencias = {}, log = console.log, enviarPorCorreo = true }) {
  if (!(tipoReporte in NOMBRES) || !fechaValida(fechaInicio) || !fechaValida(fechaFin)
    || fechaInicio > fechaFin) throw new Error("Tipo o período de reporte inválido");
  const periodo = { inicio: fechaInicio, fin: fechaFin };
  const periodoIndicadores = resolverPeriodoIndicadores(periodo);
  const salidaRelativa = rutaSalida ?? join("output", nombreArchivo(tipoReporte, periodo));
  const salida = isAbsolute(salidaRelativa) ? salidaRelativa : resolve(RAIZ, salidaRelativa);
  log(`[INFO] Iniciando reporte ${tipoReporte}.`);
  log(`[INFO] Período: ${textoPeriodo(periodo)}`);
  log(`[INFO] Indicadores: ${textoPeriodo(periodoIndicadores)}`);
  log("[INFO] Consultando alertas en Google Sheets...");
  let resultado;
  try {
    const obtenerAlertas = dependencias.obtenerAlertas ?? (async (opciones) => {
      const { AlertasService } = await import("../dist/alertas-service.js");
      return AlertasService.fromEnv().obtenerAlertas(opciones);
    });
    resultado = await obtenerAlertas({ fechaInicio, fechaFin });
    validarConsulta(resultado, periodo);
  } catch (error) {
    throw new Error("No fue posible obtener información confiable de alertas.", { cause: error });
  }
  log(`[OK] Consulta completada. ${resultado.alertas.length} alertas encontradas.`);
  if (resultado.resumen.totalAlertas !== resultado.alertas.length) {
    log("[WARN] El conteo del resumen difiere del arreglo de alertas; se usa el arreglo.");
  }
  if (resultado.alertas.length === 0) {
    log(`[INFO] No se encontraron alertas para el reporte ${tipoReporte}.`);
    log(`[INFO] Período: ${textoPeriodo(periodo)}`);
    log("[INFO] No se generó ningún PDF.");
    return { generado: false, ruta: null, cantidadAlertas: 0 };
  }

  log("[INFO] Consultando indicadores acumulados...");
  const obtenerIndicadores = dependencias.obtenerIndicadores ?? (async (rango) => {
    const { IndicadoresCombustibleService } = await import("../dist/indicadores-combustible-service.js");
    return IndicadoresCombustibleService.fromEnv().obtenerIndicadores(rango);
  });
  const indicadores = await obtenerIndicadores(periodoIndicadores);
  if (!indicadores || indicadores.periodo?.inicio !== periodoIndicadores.inicio
    || indicadores.periodo?.fin !== periodoIndicadores.fin
    || !Array.isArray(indicadores.vehiculos)) throw new Error("La respuesta de indicadores está incompleta");
  log(`[OK] Indicadores de ${indicadores.vehiculos.length} vehículos procesados.`);
  for (const advertencia of indicadores.advertencias ?? []) log(`[WARN] ${advertencia}`);

  log("[INFO] Adaptando información del reporte...");
  const adaptar = dependencias.adaptarDatos ?? (async (datos) => {
    const { adaptarDatosReporte } = await import("../dist/reporte-data-adapter.js");
    return adaptarDatosReporte(datos);
  });
  const datos = await adaptar(resultado);
  log("[OK] Datos preparados.");
  const crearReporte = dependencias.crearReporte ?? (async (config) => {
    const { ReportesPdfService } = await import("../dist/reportes-pdf-service.js");
    return new ReportesPdfService(config);
  });
  const generacion = new Date(resultado.fechaGeneracion);
  if (Number.isNaN(generacion.getTime())) throw new Error("Fecha de generación inválida en la respuesta");
  log("[INFO] Generando portada...");
  const reporte = await crearReporte({ caratula: portada(tipoReporte, periodo, periodoIndicadores,
    fechaLarga(fechaGuayaquil(generacion))), tituloSeccion: { numeracion: "romanos" } });
  reporte.agregarEncabezado({ titulo: "Incidencias de repostaje",
    subtitulo: `Control de repostajes y kilometraje · ${textoPeriodo(periodo)}` });
  reporte.agregarPiePagina({ texto: "Global Crops  |  Incidencias de repostaje" });
  log("[INFO] Generando indicadores y gráficos de rendimiento...");
  reporte.agregarIndicadoresCombustible(indicadores,
    { tituloSeccion: "Indicadores", mostrarTitulo: true });
  log("[INFO] Generando detalle de alertas...");
  reporte.nuevaPagina();
  reporte.agregarTitulo("Alertas");
  reporte.agregarAlertasVisual(datos.alertas, datos.periodo);
  reporte.nuevaPagina();
  reporte.agregarTitulo("Calendario");
  log("[INFO] Generando calendario...");
  const calendario = mesesDelCalendario(datos.calendario);
  for (const mes of calendario) {
    const clave = `${mes.anio}-${String(mes.mes).padStart(2, "0")}`;
    if (`${clave}-01` <= periodo.fin && `${clave}-31` >= periodo.inicio) {
      reporte.agregarCalendarioAgenda(mes, { periodo,
        subtitulo: `Agenda de ${mes.nombreMes ?? new Intl.DateTimeFormat("es-EC", { month: "long" }).format(new Date(Date.UTC(mes.anio, mes.mes - 1, 1)))} de ${mes.anio}` });
    }
  }
  log("[INFO] Aplicando paginación e índices...");
  const pdf = reporte.generarBuffer();
  log("[INFO] Guardando documento...");
  await mkdir(dirname(salida), { recursive: true });
  await writeFile(salida, pdf);
  log(`[OK] Reporte generado: ${rutaSalida ?? `output/${nombreArchivo(tipoReporte, periodo)}`}`);
  if (enviarPorCorreo) {
    log("[INFO] Enviando reporte por correo...");
    try {
      const enviarCorreo = dependencias.enviarCorreo ?? enviarReportePorCorreo;
      const envio = await enviarCorreo({ tipoReporte, periodo, rutaSalida: salida });
      log(`[OK] Correo enviado a ${envio.destinatario}.`);
    } catch (error) {
      throw new Error(`El PDF se guardó en ${salida}, pero no se pudo enviar por correo.`, { cause: error });
    }
  } else {
    log("[INFO] Envío por correo omitido para esta revisión.");
  }
  return { generado: true, ruta: salida, cantidadAlertas: resultado.alertas.length };
}

export async function ejecutarCLI(tipoReporte, argumentos = process.argv.slice(2)) {
  try {
    if (typeof process.loadEnvFile === "function") {
      try { process.loadEnvFile(resolve(RAIZ, ".env")); } catch (error) {
        if (error?.code !== "ENOENT") throw error;
      }
    }
    const periodo = resolverPeriodo(tipoReporte, argumentos);
    await generarReporteIncidencias({ tipoReporte, fechaInicio: periodo.inicio, fechaFin: periodo.fin });
  } catch (error) {
    const mensaje = error instanceof Error ? error.message : "Error desconocido";
    console.error(`[ERROR] ${mensaje}`);
    if (error instanceof Error && error.cause) {
      const causa = error.cause instanceof Error ? error.cause.message : String(error.cause);
      console.error(`[ERROR] Causa: ${causa.replace(/\s+/g, " ").slice(0, 500)}`);
    }
    process.exitCode = 1;
  }
}
