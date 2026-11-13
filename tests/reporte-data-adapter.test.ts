import assert from "node:assert/strict";
import { test } from "node:test";
import { adaptarDatosReporte } from "../src/reporte-data-adapter.ts";
import { resultadoAlertasNoviembre2026 } from "./fixtures/resultado-alertas-noviembre-2026.mjs";

test("conserva 30 días, seis repostajes y nueve alertas con sus evidencias", () => {
  const entrada = structuredClone(resultadoAlertasNoviembre2026);
  const copia = structuredClone(entrada);
  const datos = adaptarDatosReporte(entrada);
  assert.deepEqual(entrada, copia);
  assert.equal(datos.resumen.totalAlertas, 9);
  assert.equal(datos.resumen.totalVehiculosConAlertas, 2);
  assert.equal(datos.resumen.totalDiasConAlertas, 5);
  assert.equal(datos.alertas.length, 9);
  assert.equal(datos.alertas.filter((alerta) => alerta.alcance === "VEHICULO" || alerta.alcance === "GLOBAL").length, 2);
  assert.ok(!("meses" in datos.calendario));
  if ("meses" in datos.calendario) return;
  assert.equal(datos.calendario.dias.length, 30);
  assert.equal(datos.calendario.dias.reduce((suma, dia) => suma + (dia.eventos?.length ?? 0), 0), 6);
  assert.equal(datos.calendario.dias[0].eventos?.length, 0);
  assert.deepEqual(datos.calendario.dias[12].eventos?.[0].tiposAlerta,
    ["REPOSTAJE_VIERNES", "PICO_RECARGA"]);
  assert.equal(datos.calendario.dias[15].eventos?.length, 2);
  assert.deepEqual(datos.calendario.dias[12].validadores, entrada.calendario.dias[12].validadores);
  assert.equal(datos.alertas.find((alerta) => alerta.tipo === "PICO_RECARGA")?.detalles.promedioUltimas5, 120);
  assert.equal(datos.alertas.find((alerta) => alerta.tipo === "PRESUPUESTO_EXCEDIDO")?.fecha, null);
});

test("deduplica idRegistro y alertas por id sin cambiar el resumen ni perder originales", () => {
  const entrada = structuredClone(resultadoAlertasNoviembre2026);
  const originalEvento = entrada.calendario.dias[12].eventos[0];
  entrada.calendario.dias[12].eventos.push({ ...originalEvento,
    tiposAlerta: ["FUERA_DE_JORNADA"], campoAdicional: "evidencia extra" });
  entrada.alertas.push({ ...entrada.alertas[3], detalles: { datoExtra: 42 } });
  const datos = adaptarDatosReporte(entrada);
  assert.ok(!("meses" in datos.calendario));
  if ("meses" in datos.calendario) return;
  const eventos = datos.calendario.dias[12].eventos ?? [];
  assert.equal(eventos.length, 1);
  assert.deepEqual(eventos[0].tiposAlerta,
    ["REPOSTAJE_VIERNES", "PICO_RECARGA", "FUERA_DE_JORNADA"]);
  assert.equal(datos.alertas.length, 9);
  assert.equal(datos.resumen.totalAlertas, 9);
  assert.equal(datos.alertas.find((alerta) => alerta.id === "pico-13")?.originales.length, 2);
  assert.equal(datos.alertas.find((alerta) => alerta.id === "pico-13")?.detalles.datoExtra, 42);
});

test("rechaza calendario ausente y fechas inválidas sin inventar días", () => {
  const sinCalendario = structuredClone(resultadoAlertasNoviembre2026) as Record<string, unknown>;
  delete sinCalendario.calendario;
  assert.throws(() => adaptarDatosReporte(sinCalendario), /Falta calendario/);
  const fechaInvalida = structuredClone(resultadoAlertasNoviembre2026);
  fechaInvalida.periodo.inicio = "2026-11-31";
  assert.throws(() => adaptarDatosReporte(fechaInvalida), /fecha válida/);
});

test("admite resultado sin alertas y períodos diarios o semanales ya calculados", () => {
  const entrada = structuredClone(resultadoAlertasNoviembre2026);
  entrada.periodo = { inicio: "2026-11-02", fin: "2026-11-02" };
  entrada.calendario.dias = entrada.calendario.dias.filter((dia) => dia.fecha === "2026-11-02");
  entrada.resumen.totalAlertas = 0;
  entrada.resumen.totalVehiculosConAlertas = 0;
  entrada.resumen.totalDiasConAlertas = 0;
  entrada.alertas = [];
  entrada.erroresLectura = [{ hoja: "Matriz", fila: 7, motivo: "Prueba" }];
  entrada.erroresConciliacion = [{ tipo: "PICO_RECARGA", origen: "Matriz", placa: null,
    fecha: null, hora: null, motivo: "Prueba" }];
  const datos = adaptarDatosReporte(entrada);
  assert.equal(datos.periodo.inicio, "2026-11-02");
  assert.equal(datos.alertas.length, 0);
  assert.ok(!("meses" in datos.calendario));
  if ("meses" in datos.calendario) return;
  assert.equal(datos.calendario.dias.length, 1);
  assert.deepEqual(datos.erroresLectura, entrada.erroresLectura);
  assert.deepEqual(datos.erroresConciliacion, entrada.erroresConciliacion);

  entrada.periodo = { inicio: "2026-11-02", fin: "2026-11-08" };
  entrada.calendario.dias = resultadoAlertasNoviembre2026.calendario.dias
    .filter((dia) => dia.fecha >= entrada.periodo.inicio && dia.fecha <= entrada.periodo.fin);
  const semana = adaptarDatosReporte(entrada);
  assert.ok(!("meses" in semana.calendario));
  if ("meses" in semana.calendario) return;
  assert.equal(semana.calendario.dias.length, 7);
});

test("conserva campos adicionales del calendario de varios meses y columnas originales", () => {
  const entrada = structuredClone(resultadoAlertasNoviembre2026);
  entrada.calendario.dias[0].columnaOriginal = "valor de hoja";
  const mes = entrada.calendario;
  entrada.calendario = { meses: [mes], origenCalendario: "fuente original" };
  const datos = adaptarDatosReporte(entrada);
  assert.ok("meses" in datos.calendario);
  if (!("meses" in datos.calendario)) return;
  assert.equal(datos.calendario.origenCalendario, "fuente original");
  assert.equal(datos.calendario.meses[0].dias[0].columnaOriginal, "valor de hoja");
  assert.equal(datos.calendario.meses[0].dias[0].eventos?.length, 0);
});
