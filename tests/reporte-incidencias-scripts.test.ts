import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { adaptarDatosReporte } from "../src/reporte-data-adapter.ts";
import { ReportesPdfService } from "../src/reportes-pdf-service.ts";
import { resultadoAlertasNoviembre2026 } from "./fixtures/resultado-alertas-noviembre-2026.mjs";
import { generarReporteIncidencias, nombreArchivo, resolverPeriodo, resolverPeriodoIndicadores } from "../scripts/reporte-incidencias.js";

function respuestaPara(inicio: string, fin: string) {
  const resultado = structuredClone(resultadoAlertasNoviembre2026);
  resultado.periodo = { inicio, fin };
  resultado.alertas = resultado.alertas.filter((alerta) =>
    alerta.fecha ? alerta.fecha >= inicio && alerta.fecha <= fin : inicio === "2026-11-01" && fin === "2026-11-30");
  resultado.calendario.dias = resultado.calendario.dias.filter((dia) =>
    dia.fecha >= inicio && dia.fecha <= fin);
  resultado.resumen.totalAlertas = resultado.alertas.length;
  resultado.resumen.totalDiasConAlertas = new Set(resultado.alertas.map((alerta) => alerta.fecha).filter(Boolean)).size;
  return resultado;
}

const dependenciasPDF = { adaptarDatos: adaptarDatosReporte,
  enviarCorreo: async () => ({ destinatario: "reportes@example.com" }),
  obtenerIndicadores: async (periodo: { inicio: string; fin: string }) => ({
    periodo, resumen: { kmRecorridos: null, galonesRepostados: null, gastoCombustible: null,
      kmPorGalon: null, costoPorKm: null, vehiculosEvaluados: 0 },
    vehiculos: [], interpretaciones: [], advertencias: [],
  }),
  crearReporte: (config: ConstructorParameters<typeof ReportesPdfService>[0]) =>
    new ReportesPdfService(config) };

test("resuelve los tres períodos en Guayaquil, cruces de año y febrero bisiesto", () => {
  const instante = new Date("2026-11-14T03:00:00Z"); // En Guayaquil aún es 13 de noviembre.
  assert.deepEqual(resolverPeriodo("diario", [], instante),
    { inicio: "2026-11-13", fin: "2026-11-13" });
  assert.deepEqual(resolverPeriodo("semanal", ["--fecha=2026-11-13"]),
    { inicio: "2026-11-09", fin: "2026-11-15" });
  assert.deepEqual(resolverPeriodo("semanal", ["--fecha=2027-01-01"]),
    { inicio: "2026-12-28", fin: "2027-01-03" });
  assert.deepEqual(resolverPeriodo("mensual", ["--mes=2", "--anio=2028"]),
    { inicio: "2028-02-01", fin: "2028-02-29" });
  assert.equal(nombreArchivo("semanal", { inicio: "2026-11-09", fin: "2026-11-15" }),
    "reporte-semanal-2026-11-09-al-2026-11-15.pdf");
  assert.deepEqual(resolverPeriodoIndicadores({ fin: "2026-11-15" }),
    { inicio: "2026-11-01", fin: "2026-11-15" });
  assert.deepEqual(resolverPeriodoIndicadores({ fin: "2027-01-03" }),
    { inicio: "2027-01-01", fin: "2027-01-03" });
  assert.throws(() => resolverPeriodo("diario", ["--fecha=2026-11-31"]));
  assert.throws(() => resolverPeriodo("mensual", ["--mes=13", "--anio=2026"]));
});

test("genera PDF diario, semanal y mensual con una sola ruta compartida", async () => {
  const carpeta = await mkdtemp(join(tmpdir(), "global-crops-reportes-"));
  try {
    for (const [tipoReporte, inicio, fin, cantidad] of [
      ["diario", "2026-11-13", "2026-11-13", 2],
      ["semanal", "2026-11-09", "2026-11-15", 3],
      ["mensual", "2026-11-01", "2026-11-30", 9],
    ] as const) {
      const ruta = join(carpeta, nombreArchivo(tipoReporte, { inicio, fin }));
      const logs: string[] = [];
      const consultas: unknown[] = [];
      const estado = await generarReporteIncidencias({ tipoReporte, fechaInicio: inicio,
        fechaFin: fin, rutaSalida: ruta,
        dependencias: { ...dependenciasPDF, obtenerAlertas: async (opciones: unknown) => {
          consultas.push(opciones);
          return respuestaPara(inicio, fin);
        } }, log: (mensaje: string) => logs.push(mensaje) });
      assert.equal(estado.generado, true);
      assert.equal(estado.cantidadAlertas, cantidad);
      assert.deepEqual(consultas, [{ fechaInicio: inicio, fechaFin: fin }]);
      const pdf = (await readFile(ruta)).toString("latin1");
      assert.ok(pdf.includes(`REPORTE ${tipoReporte.toUpperCase()} DE INCIDENCIAS`));
      assert.ok(pdf.includes("Control de repostajes y kilometraje"));
      assert.ok(pdf.includes("I. Indicadores"));
      assert.ok(pdf.includes("II. Alertas"));
      assert.ok(pdf.includes("III. Calendario"));
      assert.ok(pdf.includes("1. RESUMEN DEL PERÍODO"));
      assert.ok(pdf.includes("2. CONTROL DE PRESUPUESTO MENSUAL"));
      assert.ok(pdf.includes("3. RECORRIDO Y RENDIMIENTO GENERAL"));
      assert.ok(pdf.includes("1. Agenda de NOVIEMBRE de 2026"));
      assert.ok(pdf.includes("1. Repostaje en viernes"));
      assert.ok(logs.some((linea) => linea.startsWith("[OK] Reporte generado:")));
      assert.ok(logs.includes("[OK] Correo enviado a reportes@example.com."));
    }
  } finally {
    await rm(carpeta, { recursive: true, force: true });
  }
});

test("guarda un PDF de revisión sin enviar correo", async () => {
  const carpeta = await mkdtemp(join(tmpdir(), "global-crops-revision-"));
  try {
    const ruta = join(carpeta, "revision.pdf");
    const logs: string[] = [];
    const resultado = await generarReporteIncidencias({ tipoReporte: "diario",
      fechaInicio: "2026-11-13", fechaFin: "2026-11-13", rutaSalida: ruta,
      enviarPorCorreo: false,
      dependencias: { ...dependenciasPDF,
        obtenerAlertas: async () => respuestaPara("2026-11-13", "2026-11-13"),
        enviarCorreo: async () => { throw new Error("No debe invocarse SMTP"); } },
      log: (mensaje: string) => logs.push(mensaje) });
    assert.equal(resultado.generado, true);
    assert.ok((await readFile(ruta)).subarray(0, 4).equals(Buffer.from("%PDF")));
    assert.ok(logs.some(mensaje => mensaje.includes("Envío por correo omitido")));
  } finally {
    await rm(carpeta, { recursive: true, force: true });
  }
});

test("sin alertas no adapta, no crea PDF y conserva un archivo anterior", async () => {
  const carpeta = await mkdtemp(join(tmpdir(), "global-crops-sin-alertas-"));
  try {
    const ruta = join(carpeta, "reporte-diario-2026-11-14.pdf");
    await writeFile(ruta, "PDF ANTERIOR");
    const entrada = respuestaPara("2026-11-14", "2026-11-14");
    let preparoDatos = false;
    let consultoIndicadores = false;
    let envioCorreo = false;
    const logs: string[] = [];
    const estado = await generarReporteIncidencias({ tipoReporte: "diario",
      fechaInicio: "2026-11-14", fechaFin: "2026-11-14", rutaSalida: ruta,
      dependencias: { obtenerAlertas: async () => entrada,
        enviarCorreo: async () => { envioCorreo = true; throw new Error("No debe ejecutarse"); },
        obtenerIndicadores: async () => { consultoIndicadores = true; throw new Error("No debe ejecutarse"); },
        adaptarDatos: () => { preparoDatos = true; throw new Error("No debe ejecutarse"); } },
      log: (mensaje: string) => logs.push(mensaje) });
    assert.equal(estado.generado, false);
    assert.equal(preparoDatos, false);
    assert.equal(consultoIndicadores, false);
    assert.equal(envioCorreo, false);
    assert.equal((await readFile(ruta, "utf8")), "PDF ANTERIOR");
    assert.ok(logs.includes("[INFO] No se generó ningún PDF."));
  } finally {
    await rm(carpeta, { recursive: true, force: true });
  }
});

test("si falla el correo, conserva el PDF y comunica el fallo", async () => {
  const carpeta = await mkdtemp(join(tmpdir(), "global-crops-correo-fallido-"));
  try {
    const ruta = join(carpeta, "reporte-diario.pdf");
    await assert.rejects(generarReporteIncidencias({ tipoReporte: "diario",
      fechaInicio: "2026-11-13", fechaFin: "2026-11-13", rutaSalida: ruta,
      dependencias: { ...dependenciasPDF, obtenerAlertas: async () => respuestaPara("2026-11-13", "2026-11-13"),
        enviarCorreo: async () => { throw new Error("SMTP no disponible"); } },
      log: () => {} }), /PDF se guardó.*no se pudo enviar por correo/);
    assert.ok((await readFile(ruta)).subarray(0, 4).equals(Buffer.from("%PDF")));
  } finally {
    await rm(carpeta, { recursive: true, force: true });
  }
});

test("una semana entre dos años dibuja los dos tramos del calendario", async () => {
  const carpeta = await mkdtemp(join(tmpdir(), "global-crops-semana-cruzada-"));
  try {
    const inicio = "2026-12-28";
    const fin = "2027-01-03";
    const entrada = structuredClone(resultadoAlertasNoviembre2026);
    entrada.periodo = { inicio, fin };
    entrada.alertas = [{ ...entrada.alertas[0], id: "alerta-cruce",
      fecha: "2026-12-31", hora: null, repostajes: [], detalles: {} }];
    entrada.resumen.totalAlertas = 1;
    entrada.resumen.totalDiasConAlertas = 1;
    const dias = ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31",
      "2027-01-01", "2027-01-02", "2027-01-03"];
    entrada.calendario = { meses: [
      { mes: 12, anio: 2026, nombreMes: "DICIEMBRE", dias: dias.slice(0, 4).map((fecha, i) =>
        ({ fecha, numeroDia: 28 + i, diaSemana: "", eventos: [] })) },
      { mes: 1, anio: 2027, nombreMes: "ENERO", dias: dias.slice(4).map((fecha, i) =>
        ({ fecha, numeroDia: i + 1, diaSemana: "", eventos: [] })) },
    ] };
    const ruta = join(carpeta, "semana.pdf");
    await generarReporteIncidencias({ tipoReporte: "semanal", fechaInicio: inicio, fechaFin: fin,
      rutaSalida: ruta, dependencias: { ...dependenciasPDF, obtenerAlertas: async () => entrada },
      log: () => {} });
    const pdf = (await readFile(ruta)).toString("latin1");
    assert.ok(pdf.includes("DICIEMBRE 2026"));
    assert.ok(pdf.includes("ENERO 2027"));
  } finally {
    await rm(carpeta, { recursive: true, force: true });
  }
});

test("rechaza fallos de consulta y resultados incompletos antes de crear PDF", async () => {
  const carpeta = await mkdtemp(join(tmpdir(), "global-crops-error-alertas-"));
  try {
    const ruta = join(carpeta, "reporte.pdf");
    const opciones = { tipoReporte: "diario", fechaInicio: "2026-11-14",
      fechaFin: "2026-11-14", rutaSalida: ruta, log: () => {} };
    await assert.rejects(generarReporteIncidencias({ ...opciones,
      dependencias: { obtenerAlertas: async () => { throw new Error("Fallo simulado"); } } }),
    /No fue posible obtener información confiable/);
    const incompleto = respuestaPara("2026-11-14", "2026-11-14");
    incompleto.erroresLectura = [{ hoja: "Matriz", fila: 4, motivo: "Dato inválido" }];
    await assert.rejects(generarReporteIncidencias({ ...opciones,
      dependencias: { obtenerAlertas: async () => incompleto } }),
    (error: unknown) => error instanceof Error
      && /No fue posible obtener información confiable/.test(error.message)
      && error.cause instanceof Error
      && /Matriz, fila 4: Dato inválido/.test(error.cause.message));
    await assert.rejects(readFile(ruta), /ENOENT/);
  } finally {
    await rm(carpeta, { recursive: true, force: true });
  }
});
